/**
 * What a release is made of (docs/deployment.md). The build job writes a
 * manifest of the exact source and files the tests ran on. The deploy job
 * checks it still has the same ones before it's given any credential.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

/** What the deploy ships, from the repository's root. */
const ARTIFACTS = ["apps/web/.output", "workers/ingest/generated/bundles.js"];

/** Where the manifest goes. Gitignored. */
const MANIFEST_FILE = "release/manifest.json";

/** The source and files a release was built from. */
export interface Manifest {
  /** The app's commit. */
  app: string;
  /** The plugins repository's commit. */
  plugins: string;
  /** SHA-256 of `pnpm-lock.yaml`. */
  lockfile: string;
  /** SHA-256 of `files`, to compare builds at a glance. */
  build: string;
  /** The version each built-in plugin declares, by plugin ID. */
  pluginVersions: Record<string, string>;
  /** SHA-256 of each built file, by path. */
  files: Record<string, string>;
}

/**
 * SHA-256, hex.
 * @param data What to hash.
 * @returns The digest.
 */
function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Runs git in a directory.
 * @param dir The directory.
 * @param args Arguments for git.
 * @returns Its output.
 */
function git(dir: string, args: string[]): string {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
}

/**
 * Hashes everything the deploy ships.
 * @param root The repository's root.
 * @returns Digests by path, in order; throws when something is missing.
 */
function hashArtifacts(root: string): Record<string, string> {
  const paths = ARTIFACTS.flatMap((path) => {
    if (!existsSync(join(root, path))) {
      throw new Error(`${path} is missing. Run \`pnpm build\` first.`);
    }
    if (statSync(join(root, path)).isFile()) return [path];
    const found = readdirSync(join(root, path), {
      recursive: true,
      encoding: "utf8",
    })
      .map((name) => `${path}/${name}`)
      .filter((name) => statSync(join(root, name)).isFile());
    if (found.length === 0) throw new Error(`${path} is empty`);
    return found;
  });
  return Object.fromEntries(
    paths
      .toSorted()
      .map((path) => [path, sha256(readFileSync(join(root, path)))]),
  );
}

/**
 * Reads the commit of a checkout, which must have no changes of its own.
 * @param dir The checkout.
 * @param name What to call it.
 * @returns The commit.
 */
function cleanCommit(dir: string, name: string): string {
  const changes = git(dir, ["status", "--porcelain"]);
  if (changes) {
    throw new Error(`${name} has changes that aren't committed:\n${changes}`);
  }
  return git(dir, ["rev-parse", "HEAD"]);
}

/**
 * Describes the source and built files in a checkout.
 * @param root The repository's root.
 * @param pluginVersions The version each plugin declares.
 * @returns The manifest.
 */
function describeRelease(
  root: string,
  pluginVersions: Record<string, string>,
): Manifest {
  const plugins = cleanCommit(join(root, "plugins"), "plugins/");
  const pin = JSON.parse(readFileSync(join(root, "plugins.json"), "utf8")) as {
    commit: string;
  };
  if (plugins !== pin.commit) {
    throw new Error(
      `plugins/ is at ${plugins}, but plugins.json pins ${pin.commit}`,
    );
  }
  const files = hashArtifacts(root);
  return {
    app: cleanCommit(root, "The app"),
    plugins,
    lockfile: sha256(readFileSync(join(root, "pnpm-lock.yaml"))),
    build: sha256(JSON.stringify(files)),
    pluginVersions,
    files,
  };
}

/**
 * Saves the manifest of a finished build.
 * @param root The repository's root.
 * @param pluginVersions The version each plugin declares.
 * @returns The manifest.
 */
export function saveManifest(
  root: string,
  pluginVersions: Record<string, string>,
): Manifest {
  const manifest = describeRelease(root, pluginVersions);
  writeJson(join(root, MANIFEST_FILE), manifest);
  return manifest;
}

/**
 * Lists how a checkout differs from the release that was tested.
 * @param tested The manifest from the build.
 * @param found The checkout, described now.
 * @returns Each difference; empty when they're the same.
 */
function compareManifests(tested: Manifest, found: Manifest): string[] {
  const parts = (["app", "plugins", "lockfile"] as const)
    .filter((part) => tested[part] !== found[part])
    .map((part) => `${part}: built from ${tested[part]}, here ${found[part]}`);
  const paths = new Set([
    ...Object.keys(tested.files),
    ...Object.keys(found.files),
  ]);
  const files = [...paths]
    .filter((path) => tested.files[path] !== found.files[path])
    .map((path) => {
      if (!found.files[path]) return `${path} is missing`;
      return `${path} ${tested.files[path] ? "was changed" : "wasn't in the build"}`;
    });
  return [...parts, ...files];
}

/**
 * Stops unless this checkout is exactly the release the tests ran on.
 * @param root The repository's root.
 * @returns The manifest.
 */
export function verifyRelease(root: string): Manifest {
  const file = join(root, MANIFEST_FILE);
  if (!existsSync(file)) {
    throw new Error(
      `${MANIFEST_FILE} is missing. Run \`pnpm build && pnpm release:manifest\` first.`,
    );
  }
  const tested = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  const differences = compareManifests(
    tested,
    describeRelease(root, tested.pluginVersions),
  );
  if (differences.length > 0) {
    throw new Error(
      `This isn't the release that was tested:\n${differences.join("\n")}`,
    );
  }
  return tested;
}

/**
 * Writes a file as readable JSON.
 * @param file Its path.
 * @param value What to write.
 * @returns Nothing.
 */
export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, undefined, 2)}\n`);
}
