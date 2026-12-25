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
import { isInstaller, mirrorAssets } from "./packages.ts";
import { deleteOtherVersions, isHosted } from "./storage.ts";

const APP_TAG = /^v?(\d+\.\d+\.\d+)$/;

function versionOf(release: Release): string {
  return release.tag_name.replace(/^v/, "");
}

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

function describeRelease(release: Release) {
  return {
    url: release.html_url,
    notes: release.body,
    published_at: release.published_at,
    mirrored_at: new Date().toISOString(),
  };
}

async function mirrorApp(release: Release, mirrored: Package[]): Promise<ReleaseRow> {
  const packages = await mirrorAssets(
    versionOf(release),
    release.assets.filter(isInstaller),
    mirrored,
  );
  const installer = packages.find(({ name, url }) => /\.exe$/i.test(name) && isHosted(url));
  return {
    ...describeRelease(release),
    version: versionOf(release),
    // The app downloads and starts this file, so it is only ever one from our bucket.
    download_url: installer?.url ?? null,
    packages,
  };
}

async function publishApp(row: ReleaseRow, version: string): Promise<void> {
  await writeRow("app_release", row);
  // Only now, as the row before pointed at the files of the old version.
  await deleteOtherVersions(version).catch((error) =>
    console.error("aurora-api: could not delete the old versions:", error)
  );
}

/** Mirrors an app release again, whether it changed or not. */
export async function storeAppRelease(target: StoreTarget | null): Promise<ReleaseRow | null> {
  const release = target
    ? await fetchReleaseByTag(target.repo, target.tag)
    : (await fetchReleases()).find(({ tag_name }) => APP_TAG.test(tag_name));
  if (!release) return null;
  const row = await mirrorApp(release, []);
  if (!row.download_url) throw new Error("The Windows installer was not stored");
  await publishApp(row, versionOf(release));
  return row;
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
    if (!release) return stored;
    const row = await mirrorApp(release, stored?.packages ?? []);
    // A release appears at GitHub before its installers do.
    if (!row.download_url) {
      if (stored) await touchRow(key);
      return stored;
    }
    await publishApp(row, versionOf(release));
    return row;
  }

  const release = releases.find(({ tag_name }) => tag_name.toLowerCase().includes("lsp"));
  const manifest = release?.assets.find(({ name }) => name === "manifest.json");
  if (!release || !manifest) return stored;
  // The manifest has the addresses of the bundles, which are at GitHub.
  const row = {
    ...describeRelease(release),
    version: null,
    download_url: manifest.browser_download_url,
    packages: [],
    mirrored_at: null,
  };
  await writeRow(key, row);
  return row;
}
