import type { Package } from "./cache.ts";
import { MAX_ASSET_BYTES } from "./config.ts";
import { type Asset, downloadAsset } from "./github.ts";
import { LSP_EXCLUDED_FROM_STORAGE } from "./lsp-config.ts";
import { ensureBucket, isHosted, uploadFile } from "./storage.ts";

const INSTALLER = /\.(exe|msi|dmg|app\.tar\.gz|appimage|deb|rpm)$/i;
const NOT_A_BUNDLE = /^manifest\.json$|^source code|\.(sha256|sha512|sig|asc)$/i;

export function isInstaller(asset: Asset): boolean {
  return INSTALLER.test(asset.name);
}

export function isBundle(asset: Asset): boolean {
  return !NOT_A_BUNDLE.test(asset.name);
}

/** Bundles are named `<language>-<version>-<platform>.<ext>`. */
export function isStoredBundle(asset: Asset): boolean {
  const language = asset.name.toLowerCase().split("-")[0];
  return isBundle(asset) && !LSP_EXCLUDED_FROM_STORAGE.includes(language);
}

function architecture(name: string): string {
  if (/arm64|aarch64/i.test(name)) return "arm64";
  if (/x64|amd64|x86_64/i.test(name)) return "x64";
  return /x86|win32|386/i.test(name) ? "x86" : "x64";
}

/** The name becomes a part of a path in the bucket, so it must not leave its folder. */
function safeName(name: string): string {
  return name
    .replace(/[\0-\x1f\x7f]/g, "")
    .replace(/[/\\]|\.\.+/g, "_")
    .replace(/^\.+/, "")
    .trim();
}

/** A package that is downloaded from GitHub. */
export function githubPackage(asset: Asset): Package {
  const name = safeName(asset.name);
  return { name, arch: architecture(name), size: asset.size, url: asset.browser_download_url };
}

async function mirrorAsset(folder: string, asset: Asset): Promise<Package> {
  const source = githubPackage(asset);
  if (asset.size > MAX_ASSET_BYTES) {
    console.warn(`aurora-api: ${asset.name} is too large, so it stays on GitHub`);
    return source;
  }
  try {
    const bytes = await downloadAsset(asset);
    const url = await uploadFile(`${folder}/${source.name}`, bytes);
    return { ...source, size: bytes.byteLength, url };
  } catch (error) {
    console.error(`aurora-api: could not mirror ${asset.name}:`, error);
    return source;
  }
}

/**
 * Copies assets into the bucket. What cannot be stored keeps its address at
 * GitHub, and what `mirrored` has already is not copied again.
 */
export async function mirrorAssets(
  folder: string,
  assets: Asset[],
  mirrored: Package[] = [],
): Promise<Package[]> {
  await ensureBucket().catch((error) => console.error("aurora-api: no bucket:", error));
  const packages: Package[] = [];
  // One at a time, because each is held in memory.
  for (const asset of assets) {
    const { name } = githubPackage(asset);
    const existing = mirrored.find(
      (entry) => entry.name === name && entry.size === asset.size && isHosted(entry.url),
    );
    packages.push(existing ?? (await mirrorAsset(folder, asset)));
  }
  return packages;
}
