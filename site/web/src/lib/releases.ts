import { AURORA_API_URL } from "./appConfig";

// Not `/latest`, which can be the release of the language servers.
const GITHUB_API_URL = "https://api.github.com/repos/TheShiveshNetwork/aurora-term/releases?per_page=30";

export type PlatformKey = "windows" | "macos" | "linux";
export type CpuKey = "x64" | "arm64";

export interface Installer {
  name: string;
  platform: PlatformKey;
  cpu: CpuKey;
  /** In bytes. */
  size: number;
  url: string;
}

export interface LatestRelease {
  version: string;
  /** The preferred ones of a platform come first. */
  installers: Installer[];
}

/** The backend can be busy with copying a new release. */
const BACKEND_TIMEOUT_MS = 5000;

const FORMATS: Array<Pick<Installer, "platform" | "cpu"> & { pattern: RegExp }> = [
  { platform: "windows", cpu: "x64", pattern: /_x64-setup\.exe$/i },
  { platform: "macos", cpu: "arm64", pattern: /_aarch64\.dmg$/i },
  { platform: "macos", cpu: "x64", pattern: /_x64\.dmg$/i },
  { platform: "macos", cpu: "arm64", pattern: /_aarch64\.app\.tar\.gz$/i },
  { platform: "macos", cpu: "x64", pattern: /_x64\.app\.tar\.gz$/i },
  { platform: "linux", cpu: "x64", pattern: /_amd64\.deb$/i },
  { platform: "linux", cpu: "arm64", pattern: /_arm64\.deb$/i },
  { platform: "linux", cpu: "x64", pattern: /x86_64\.rpm$/i },
  { platform: "linux", cpu: "arm64", pattern: /aarch64\.rpm$/i },
  { platform: "linux", cpu: "x64", pattern: /_amd64\.AppImage$/i },
];

interface Download {
  name: string;
  size: number;
  url: string;
}

function createRelease(version: string, downloads: Download[]): LatestRelease {
  const installers = FORMATS.flatMap(({ platform, cpu, pattern }) =>
    downloads.filter(({ name }) => pattern.test(name)).map((download) => ({ ...download, platform, cpu })),
  );
  if (installers.length === 0) throw new Error(`Release ${version} has no installers`);
  return { version, installers };
}

async function fetchJson<Body>(url: string, signal: AbortSignal): Promise<Body> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} answered with status ${response.status}`);
  return response.json();
}

async function fetchFromGithub(signal: AbortSignal): Promise<LatestRelease> {
  const releases = await fetchJson<
    Array<{
      tag_name: string;
      draft: boolean;
      prerelease: boolean;
      assets: Array<{ name: string; size: number; browser_download_url: string }>;
    }>
  >(GITHUB_API_URL, signal);
  const release = releases.find(({ tag_name, draft, prerelease }) => /^v\d/.test(tag_name) && !draft && !prerelease);
  if (!release) throw new Error("There is no release of the app");
  const { tag_name, assets } = release;
  return createRelease(
    tag_name.replace(/^v/, ""),
    assets.map(({ name, size, browser_download_url }) => ({ name, size, url: browser_download_url })),
  );
}

/** The release that our backend has copied, or the one at GitHub when it does not answer. */
export async function fetchLatestRelease(signal: AbortSignal): Promise<LatestRelease> {
  try {
    const { version, packages } = await fetchJson<{ version: string; packages: Download[] }>(
      `${AURORA_API_URL}/v1/update/latest`,
      AbortSignal.any([signal, AbortSignal.timeout(BACKEND_TIMEOUT_MS)]),
    );
    return createRelease(version, packages);
  } catch (error) {
    signal.throwIfAborted();
    console.warn("Asking GitHub for the latest release:", error);
    return fetchFromGithub(signal);
  }
}
