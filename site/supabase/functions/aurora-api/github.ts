import { GITHUB_REPO, GITHUB_TOKEN } from "./config.ts";

export interface Asset {
  name: string;
  size: number;
  browser_download_url: string;
}

export interface Release {
  tag_name: string;
  html_url: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: Asset[];
}

async function request(path: string): Promise<Response> {
  const url = `https://api.github.com${path}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "aurora-update-check",
  };
  if (!GITHUB_TOKEN) return fetch(url, { headers });
  const response = await fetch(url, {
    headers: { ...headers, Authorization: `Bearer ${GITHUB_TOKEN}` },
  });
  if (response.status !== 401) return response;
  console.warn("aurora-api: GitHub rejected the token, trying without it");
  return fetch(url, { headers });
}

/** The releases of the configured repository, newest first. */
export async function fetchReleases(): Promise<Release[]> {
  if (!GITHUB_REPO) throw new Error("AURORA_GITHUB_REPO is not set");
  const response = await request(`/repos/${GITHUB_REPO}/releases?per_page=100`);
  if (!response.ok) throw new Error(`GitHub releases request failed: ${response.status}`);
  const releases: Release[] = await response.json();
  return releases.filter((release) => !release.draft && !release.prerelease);
}

export async function fetchReleaseByTag(repo: string, tag: string): Promise<Release | null> {
  const response = await request(`/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub release lookup failed: ${response.status}`);
  const release: Release = await response.json();
  return release.draft || release.prerelease ? null : release;
}

export async function downloadAsset(asset: Asset): Promise<ArrayBuffer> {
  const response = await fetch(asset.browser_download_url, {
    headers: GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {},
  });
  if (!response.ok) throw new Error(`download failed: ${response.status}`);
  return response.arrayBuffer();
}
