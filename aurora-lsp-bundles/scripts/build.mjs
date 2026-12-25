// Build orchestrator for `aurora-lsp-bundles`.
//
// For every language in `registry.mjs` it produces one versioned tarball per
// platform, computes their sha256, and regenerates `manifest.json`. Tarballs are
// uploaded to a GitHub Release so the app's `aurora-lsp-fetch` can download them.
//
// Run in CI (see .github/workflows/build.yml). Locally: `node scripts/build.mjs`.
//
// Env:
//   GITHUB_TOKEN   required for release upload + private registry access
//   NODE_AUTH_TOKEN optional for npm installs
//   SKIP_UPLOAD=1  build + write manifest.json but do not upload

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, mkdirSync, chmodSync, readFileSync, writeFileSync, cpSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { gunzipSync } from "node:zlib";
import { join, basename } from "node:path";
import { REGISTRY, HOST_TOOLCHAIN, PLATFORMS, substitute } from "./registry.mjs";

const ROOT = process.cwd();
const DIST = join(ROOT, "dist");
const HASH_CHARS = 8;
const SKIP_UPLOAD = process.env.SKIP_UPLOAD === "1";

// All bundles + manifest.json live in ONE rolling GitHub release so we never
// accumulate releases. Asset names are <lang>-<ver>-<hash>-<plat>. Clients
// cache by version and only re-download when the manifest changes.
const REPO = "TheShiveshNetwork/aurora-term";
const RELEASE_TAG = "lsp-bundles";
const RAW_BASE = `https://github.com/${REPO}/releases/download/${RELEASE_TAG}`;
// `gh` reads GH_TOKEN; mirror GITHUB_TOKEN so CI secrets work transparently.
if (process.env.GITHUB_TOKEN && !process.env.GH_TOKEN) process.env.GH_TOKEN = process.env.GITHUB_TOKEN;

function sh(cmd, args, cwd, opts = {}) {
  console.log("+", cmd, args.join(" "));
  execFileSync(cmd, args, { cwd, stdio: "inherit", env: process.env, ...opts });
}

// On Windows `npm` is a `npm.cmd` shim that `execFileSync` cannot launch
// directly; it must run through the command interpreter (`shell: true`).
function npmOpts() {
  return process.platform === "win32" ? { shell: true } : {};
}

function sha256File(p) {
  const h = createHash("sha256");
  h.update(readFileSync(p));
  return h.digest("hex");
}

function tmp() {
  return mkdtempSync(join(tmpdir(), "aurora-bundle-"));
}

// Normalize an upstream asset into a `.tar.gz` (or pass-through `.zip`) whose
// internal layout is preserved; returns the local bundle path + ext.
function repackage(assetPath, work, program) {
  const lower = basename(assetPath).toLowerCase();
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz") || lower.endsWith(".tar")) {
    return { path: assetPath, ext: "tar.gz" };
  }
  if (lower.endsWith(".tar.xz") || lower.endsWith(".txz") || lower.endsWith(".tar.bz2")) {
    const ex = mkdtempSync(join(work, "extract-"));
    sh("tar", ["-xf", assetPath, "-C", ex]);
    const out = join(work, "bundle.tar.gz");
    sh("tar", ["-czf", out, "-C", ex, "."]);
    return { path: out, ext: "tar.gz" };
  }
  if (lower.endsWith(".zip")) {
    return { path: assetPath, ext: "zip" };
  }
  // A single executable, which may be compressed (rust-analyzer, taplo): the
  // app looks for it under the name in `entry_relative`.
  const content = readFileSync(assetPath);
  const folder = mkdtempSync(join(work, "raw-"));
  writeFileSync(join(folder, program), lower.endsWith(".gz") ? gunzipSync(content) : content);
  chmodSync(join(folder, program), 0o755);
  const out = join(work, "raw.tar.gz");
  sh("tar", ["-czf", out, "-C", folder, program]);
  return { path: out, ext: "tar.gz" };
}

async function fetchLatestRelease(repo) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "aurora-lsp-bundles" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const rel = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers });
  if (rel.ok) return await rel.json();
  const list = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, { headers });
  if (!list.ok) throw new Error(`github releases for ${repo}: ${list.status}`);
  const rels = await list.json();
  const withAssets = (rels || []).filter((r) => (r.assets || []).length > 0);
  const pick = withAssets[0];
  if (!pick) throw new Error(`no release with assets in ${repo}`);
  return pick;
}

async function latestReleaseAsset(spec, plat, work) {
  // Use the upstream's actual latest release tag, not a hardcoded guess.
  const json = await fetchLatestRelease(spec.repo);
  // Some upstreams prefix the release tag with the project name
  // (e.g. `clangd-19.0.0`, `haskell-language-server-2.9.0.0`). Strip that prefix
  // so `{version}` substitution yields the bare version used in asset filenames.
  const project = (spec.repo.split("/")[1] || "").toLowerCase();
  const stripTagPrefix = (t) =>
    project && t.toLowerCase().startsWith(`${project}-`) ? t.slice(project.length + 1) : t;
  const tag = stripTagPrefix(String(json.tag_name || "").replace(/^v/, ""));
  const pattern = spec.assets?.[plat.key] || spec.asset;
  const want = substitute(pattern, plat, tag);
  const assets = json.assets || [];
  // Normalize by stripping archive extensions so patterns that omit them
  // (e.g. rust `rust-analyzer-{target}`) still match `…-aarch64-apple-darwin.gz`
  // precisely, instead of grabbing a wrong-platform asset via substring match.
  const norm = (s) => s.toLowerCase().replace(/\.(tar\.gz|tgz|tar|zip|gz)$/, "");
  const wantNorm = norm(want);
  // When no exact normalized match exists, fall back to a substring match but
  // reject assets that clearly belong to a different platform (so a shared
  // prefix like `terraform-ls_0.39.0` doesn't grab the linux build on windows).
  const FOREIGN_HINTS = {
    "win-x64": ["linux", "macos", "mac", "darwin"],
    "linux-x64": ["windows", "win", "macos", "mac", "darwin"],
    "darwin-x64": ["windows", "win", "linux"],
    "darwin-arm64": ["windows", "win", "linux"],
  };
  const name = assets.find((a) => norm(a.name) === wantNorm)?.name
    || assets.find((a) => {
         const n = a.name.toLowerCase();
         if (!n.includes(wantNorm)) return false;
         const foreign = (FOREIGN_HINTS[plat.key] || []).some((h) => n.includes(h));
         return !foreign;
       })?.name;
  if (!name) throw new Error(`no asset '${want}' in ${spec.repo}@${tag}; have: ${assets.map((a) => a.name).join(", ")}`);
  const a = assets.find((x) => x.name === name);
  const dl = join(work, name);
  const dlHeaders = { "User-Agent": "aurora-lsp-bundles" };
  if (process.env.GITHUB_TOKEN) dlHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const r2 = await fetch(a.browser_download_url, { headers: dlHeaders });
  if (!r2.ok) throw new Error(`download ${a.browser_download_url} failed: ${r2.status}`);
  writeFileSync(dl, Buffer.from(await r2.arrayBuffer()));
  return { dl, version: tag };
}

async function buildNpm(spec, plat, work) {
  // Install latest (no pin) and derive the real resolved version afterward.
  const pkgs = [spec.package, ...(spec.extra || [])];
  sh("npm", ["install", "--no-save", "--prefix", work, ...pkgs], work, npmOpts());
  // Read the real bin entry from the installed package's own package.json.
  const pkgJson = JSON.parse(readFileSync(join(work, "node_modules", spec.package, "package.json"), "utf8"));
  const version = pkgJson.version;
  const bins = pkgJson.bin;
  const binVal = typeof bins === "string" ? bins : bins?.[spec.bin || spec.package];
  if (!binVal) throw new Error(`npm bin '${spec.bin || spec.package}' not found in ${spec.package}`);
  const entry = `node_modules/${spec.package}/${binVal}`;
  if (!existsSync(join(work, entry))) throw new Error(`npm bin missing: ${entry}`);
  const out = join(work, "bundle.tar.gz");
  sh("tar", ["-czf", out, "-C", work, "node_modules"]);
  return { bundle: out, ext: "tar.gz", entry_relative: entry, kind: "node", version };
}

async function buildGithub(spec, plat, work) {
  const { dl, version } = await latestReleaseAsset(spec, plat, work);
  const entry_relative = substitute(spec.entry_relative, plat, version);
  const { path, ext } = repackage(dl, work, basename(spec.entry_relative) + (plat.os === "windows" ? ".exe" : ""));
  assertContains(path, plat.os === "windows" ? [`${entry_relative}.exe`, entry_relative] : [entry_relative]);
  return { bundle: path, ext, entry_relative, kind: "native", version };
}

// Fails the build of a bundle whose program is not where the manifest says.
function assertContains(archive, names) {
  const isZip = archive.endsWith(".zip") && process.platform !== "win32";
  const listing = isZip
    ? execFileSync("unzip", ["-Z1", archive], { encoding: "utf8", maxBuffer: 1e8 })
    : execFileSync("tar", ["-tf", archive], { encoding: "utf8", maxBuffer: 1e8 });
  const files = new Set(listing.split(/\r?\n/).map((file) => file.replace(/^\.\//, "")));
  if (!names.some((name) => files.has(name))) throw new Error(`${basename(archive)} has no ${names[0]}`);
}

async function latestGoVersion(module) {
  const r = await fetch(`https://proxy.golang.org/${module}/@latest`);
  if (!r.ok) throw new Error(`go latest for ${module}: ${r.status}`);
  const v = (await r.json()).Version || "";
  return v.replace(/^v/, "");
}

async function buildGo(spec, plat, work) {
  const version = spec.version || (await latestGoVersion(spec.module));
  // Go refuses GOBIN for another platform, and then uses a folder below GOPATH/bin.
  const gopath = join(work, "go");
  const env = { ...process.env, GOPATH: gopath, GOOS: plat.goos, GOARCH: plat.goarch, GOFLAGS: "-modcacherw" };
  delete env.GOBIN;
  sh("go", ["install", `${spec.module}@v${version}`], work, { env });
  const binName = basename(spec.entry_relative) + (plat.os === "windows" ? ".exe" : "");
  const gobin = [join(gopath, "bin"), join(gopath, "bin", `${plat.goos}_${plat.goarch}`)].find((folder) => existsSync(join(folder, binName)));
  if (!gobin) throw new Error(`go install produced no ${binName}`);
  const out = join(work, "bundle.tar.gz");
  sh("tar", ["-czf", out, "-C", gobin, binName]);
  return { bundle: out, ext: "tar.gz", entry_relative: spec.entry_relative, kind: "native", version };
}

async function buildOne(spec, plat) {
  const work = tmp();
  let result;
  if (spec.eco === "npm") result = await buildNpm(spec, plat, work);
  else if (spec.eco === "github") result = await buildGithub(spec, plat, work);
  else if (spec.eco === "go") result = await buildGo(spec, plat, work);
  else throw new Error(`unsupported eco ${spec.eco}`);

  const sha = sha256File(result.bundle);
  const version = result.version || spec.version;
  // With the hash, a rebuild does not replace a file that the published manifest still names.
  const assetName = `${spec.id}-${version}-${sha.slice(0, HASH_CHARS)}-${plat.key}.${result.ext}`;
  const dst = join(DIST, spec.id, plat.key, assetName);
  mkdirSync(join(DIST, spec.id, plat.key), { recursive: true });
  cpSync(result.bundle, dst);
  rmSync(work, { recursive: true, force: true });
  console.log(`built ${assetName} (${result.kind}) sha256=${sha}`);
  return { assetName, sha, kind: result.kind, entry_relative: result.entry_relative, version };
}

// Publishes every bundle to a single rolling release, so that the URL of the
// manifest stays the same. The manifest comes after the bundles that it names, and the old bundles
// are deleted last, so that the release works all the time.
async function publishRollingRelease(bundles, manifest) {
  if (SKIP_UPLOAD) { console.log("SKIP_UPLOAD set; not publishing"); return; }
  if (!process.env.GH_TOKEN) throw new Error("GITHUB_TOKEN required to publish bundles");
  const release = (command, ...args) => sh("gh", ["release", command, RELEASE_TAG, "--repo", REPO, ...args], ROOT);
  const notes = `Automated prebuilt LSP bundles @ ${new Date().toISOString()}`;
  const list = ["release", "view", RELEASE_TAG, "--repo", REPO, "--json", "assets", "--jq", ".assets[].name"];
  let published = [];
  try {
    published = execFileSync("gh", list, { encoding: "utf8" }).split("\n").filter(Boolean);
    release("edit", "--latest=false", "--notes", notes);
  } catch {
    release("create", "--latest=false", "--title", "LSP Bundles", "--notes", notes);
  }
  if (bundles.length > 0) release("upload", "--clobber", ...bundles);
  release("upload", "--clobber", manifest);
  const current = new Set([...bundles, manifest].map((file) => basename(file)));
  for (const name of published.filter((name) => !current.has(name))) release("delete-asset", name, "--yes");
  console.log(`published ${bundles.length} bundles to rolling release ${RELEASE_TAG}`);
}

// Regenerate manifest.json from already-built `dist/` artifacts without any
// network access. Used when the build was killed mid-run (e.g. CI/network) and
// the successfully produced bundles should still be published.
async function manifestFromDist() {
  const manifest = {};
  for (const spec of REGISTRY) {
    if (HOST_TOOLCHAIN.includes(spec.id)) continue;
    const platforms = {};
    let langVersion, langKind, langEntry;
    for (const plat of PLATFORMS) {
      const dir = join(DIST, spec.id, plat.key);
      if (!existsSync(dir)) continue;
      const files = readdirSync(dir).filter((f) => /\.(tar\.gz|zip)$/i.test(f));
      if (files.length === 0) continue;
      const assetName = files[0];
      const sha = sha256File(join(dir, assetName));
      const ext = assetName.endsWith(".zip") ? "zip" : "tar.gz";
      const base = assetName.slice(0, assetName.length - (ext.length + 1));
      // assetName = "<id>-<version>-<hash>-<plat>.<ext>" -> recover the real version.
      langVersion = base.slice(spec.id.length + 1, base.length - (HASH_CHARS + 1 + plat.key.length + 1));
      langKind = spec.eco === "npm" ? "node" : "native";
      langEntry = substitute(spec.entry_relative, plat, langVersion);
      const url = `${RAW_BASE}/${assetName}`;
      platforms[plat.key] = { url, sha256: sha };
    }
    if (Object.keys(platforms).length === 0) continue;
    manifest[spec.id] = { version: langVersion, entry_kind: langKind, entry_relative: langEntry, args: spec.args, platforms };
  }
  writeFileSync(join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`manifest.json regenerated from dist/ (${Object.keys(manifest).length} languages)`);
}

async function main() {
  if (process.env.FROM_DIST === "1") { await manifestFromDist(); return; }
  mkdirSync(DIST, { recursive: true });
  const manifest = {};
  const toUpload = [];
  for (const spec of REGISTRY) {
    if (HOST_TOOLCHAIN.includes(spec.id)) continue; // resolved from PATH at runtime
    const platforms = {};
    let langVersion, langKind, langEntry;
    for (const plat of PLATFORMS) {
      try {
        const r = await buildOne(spec, plat);
        langVersion = r.version;
        langKind = r.kind;
        langEntry = r.entry_relative;
        platforms[plat.key] = { url: `${RAW_BASE}/${r.assetName}`, sha256: r.sha };
        toUpload.push(join(DIST, spec.id, plat.key, r.assetName));
      } catch (e) {
        console.error(`SKIP ${spec.id} (${plat.key}): ${e.message}`);
      }
    }
    if (Object.keys(platforms).length === 0) {
      console.error(`SKIP language ${spec.id}: no platforms built`);
      continue;
    }
    manifest[spec.id] = {
      version: langVersion,
      entry_kind: langKind,
      entry_relative: langEntry,
      args: spec.args,
      platforms,
    };
  }
  // Host-toolchain languages are intentionally absent from the manifest.
  for (const id of HOST_TOOLCHAIN) {
    if (manifest[id]) delete manifest[id];
  }
  writeFileSync(join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await publishRollingRelease(toUpload, join(ROOT, "manifest.json"));
}

main().catch((e) => { console.error(e); process.exit(1); });
