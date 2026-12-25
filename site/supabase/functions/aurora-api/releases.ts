import {
  isFresh,
  type Package,
  readRow,
  type ReleaseKey,
  type ReleaseRow,
  touchRow,
  writeRow,
} from "./cache.ts";
import { fetchReleaseByTag, fetchReleases, type Release } from "./github.ts";
import { githubPackage, isBundle, isInstaller, isStoredBundle, mirrorAssets } from "./packages.ts";
import { isHosted, pruneFolder, pruneOtherVersions } from "./storage.ts";

const LSP_FOLDER = "lsp-bundles";
const APP_TAG = /^v?(\d+\.\d+\.\d+)$/;

export interface StoreTarget {
  repo: string;
  tag: string;
}

/** Reads the release that a request names. Throws when it cannot be one. */
export function parseStoreTarget(repo = "", tag = ""): StoreTarget | null {
  if (!repo && !tag) return null;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !APP_TAG.test(tag)) {
    throw new Error("Invalid store target");
  }
  return { repo, tag };
}

function logFailure(error: unknown) {
  console.error("aurora-api: could not delete old files:", error);
}

function describeRelease(release: Release) {
  return {
    url: release.html_url,
    notes: release.body,
    published_at: release.published_at,
    mirrored_at: new Date().toISOString(),
  };
}

async function storeApp(release: Release, mirrored?: Package[]): Promise<ReleaseRow> {
  const version = release.tag_name.replace(/^v/, "");
  const packages = await mirrorAssets(version, release.assets.filter(isInstaller), mirrored);
  const hosted = packages.filter((entry) => isHosted(entry.url));
  if (hosted.length > 0) await pruneOtherVersions(version).catch(logFailure);

  const primary = hosted.find((entry) => entry.name.toLowerCase().endsWith(".exe")) ?? hosted[0];
  const row = {
    ...describeRelease(release),
    version,
    // The app installs this file, so it is only ever one from our bucket.
    download_url: primary?.url ?? null,
    packages,
  };
  await writeRow("app_release", row);
  return row;
}

async function storeLsp(release: Release): Promise<ReleaseRow> {
  const stored = await mirrorAssets(LSP_FOLDER, release.assets.filter(isStoredBundle));
  const hosted = stored.filter((entry) => isHosted(entry.url)).map((entry) => entry.name);
  if (hosted.length > 0) await pruneFolder(LSP_FOLDER, hosted).catch(logFailure);

  const onGithub = release.assets.filter((asset) => isBundle(asset) && !isStoredBundle(asset));
  const manifest = release.assets.find((asset) => asset.name === "manifest.json");
  const row = {
    ...describeRelease(release),
    version: null,
    download_url: manifest?.browser_download_url ?? null,
    packages: [...stored, ...onGithub.map(githubPackage)],
  };
  await writeRow("lsp_release", row);
  return row;
}

/** Mirrors an app release again, whether it changed or not. */
export async function storeAppRelease(target: StoreTarget | null): Promise<ReleaseRow | null> {
  const release = target
    ? await fetchReleaseByTag(target.repo, target.tag)
    : (await fetchReleases()).find(({ tag_name }) => APP_TAG.test(tag_name));
  return release ? storeApp(release) : null;
}

/** The latest release, from the cache unless that is too old. */
export async function latestRelease(key: ReleaseKey): Promise<ReleaseRow | null> {
  const stored = await readRow(key);
  if (stored && isFresh(key, stored)) return stored;

  let releases: Release[];
  try {
    releases = await fetchReleases();
  } catch (error) {
    // The files of the old release are still there, so it is better than nothing.
    console.error("aurora-api: serving the old release:", error);
    return stored;
  }

  if (key === "app_release") {
    const release = releases.find(({ tag_name }) => APP_TAG.test(tag_name));
    if (!release) return null;
    const isStored = stored?.version === release.tag_name.replace(/^v/, "");
    return storeApp(release, isStored ? stored.packages ?? [] : []);
  }

  const release = releases.find(({ tag_name }) => tag_name.toLowerCase().includes("lsp"));
  if (!release) return null;
  if (stored?.published_at && release.published_at) {
    if (new Date(release.published_at) <= new Date(stored.published_at)) {
      await touchRow(key);
      return stored;
    }
  }
  return storeLsp(release);
}
