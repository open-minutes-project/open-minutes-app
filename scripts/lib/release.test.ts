import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  compareRecord,
  deployedVersions,
  effectivePlugins,
  type LiveState,
  type ReleaseRecord,
} from "./release-record.ts";
import { saveManifest, verifyRelease } from "./release.ts";

let root: string;

/**
 * Runs git in the pretend checkout, as nobody in particular.
 * @param dir The directory inside it.
 * @param args Arguments for git.
 * @returns Its output.
 */
function git(dir: string, ...args: string[]): string {
  const identity = ["-c", "user.name=Test", "-c", "user.email=t@example.org"];
  return execFileSync(
    "git",
    [...identity, "-c", "commit.gpgsign=false", ...args],
    { cwd: join(root, dir), encoding: "utf8" },
  ).trim();
}

/**
 * Writes a file in the pretend checkout.
 * @param path Its path.
 * @param text Its contents.
 * @returns Nothing.
 */
function write(path: string, text: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

/**
 * Commits everything in a checkout.
 * @param dir The checkout.
 * @returns The commit.
 */
function commit(dir: string): string {
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "Change");
  return git(dir, "rev-parse", "HEAD");
}

const bundle = "workers/ingest/generated/bundles.js";
const page = "apps/web/.output/server/index.mjs";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "release-"));
  write("plugins/source.ts", "plugin");
  git("plugins", "init", "-q");
  write("plugins.json", JSON.stringify({ commit: commit("plugins") }));
  write(".gitignore", "/plugins/\n/release/\n.output\nbundles.js\n");
  write("pnpm-lock.yaml", "lock");
  git(".", "init", "-q");
  commit(".");
  write(bundle, "bundle");
  write(page, "page");
  saveManifest(root, { example: "1.0.0" });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("checking a release before it's deployed", () => {
  test("the build that was tested passes", () => {
    expect(verifyRelease(root).app).toBe(git(".", "rev-parse", "HEAD"));
  });

  test("a missing, changed or added file blocks it", () => {
    write(page, "tampered");
    write("apps/web/.output/server/extra.mjs", "extra");
    expect(() => verifyRelease(root)).toThrow(
      /extra\.mjs wasn't in the build[\s\S]*index\.mjs was changed|index\.mjs was changed[\s\S]*extra\.mjs wasn't in the build/u,
    );
    rmSync(join(root, bundle));
    expect(() => verifyRelease(root)).toThrow("bundles.js is missing");
  });

  test("a missing manifest blocks it", () => {
    rmSync(join(root, "release"), { recursive: true });
    expect(() => verifyRelease(root)).toThrow("manifest.json is missing");
  });

  test("plugins at another commit than the pin block it", () => {
    write("plugins/source.ts", "newer plugin");
    expect(() => verifyRelease(root)).toThrow("aren't committed");
    commit("plugins");
    expect(() => verifyRelease(root)).toThrow("plugins.json pins");
  });

  test("another app commit or lockfile blocks it", () => {
    write("pnpm-lock.yaml", "another lock");
    commit(".");
    expect(() => verifyRelease(root)).toThrow(/app: built[\s\S]*lockfile/u);
  });
});

const record: ReleaseRecord = {
  app: "a",
  plugins: "p",
  lockfile: "l",
  build: "b",
  pluginVersions: { legistar: "1.0.0" },
  at: "2026-12-28T00:00:00.000Z",
  rehearsal: false,
  migrations: { from: "1.sql", to: "2.sql" },
  effectivePlugins: effectivePlugins({ legistar: "1.0.0" }, []),
  workers: { web: "v1", ingest: "v2" },
};

const live: LiveState = {
  migration: "2.sql",
  effectivePlugins: record.effectivePlugins,
  workers: { web: ["v1"], ingest: ["v2"] },
};

describe("comparing a record with what's live", () => {
  test("nothing to report when they match", () => {
    expect(compareRecord(record, live)).toEqual([]);
  });

  test("names each thing that changed since", () => {
    const uploaded = [
      { plugin_id: "legistar", version: "1.1.0", sha256: "f".repeat(64) },
    ];
    expect(
      compareRecord(record, {
        migration: "3.sql",
        effectivePlugins: effectivePlugins(record.pluginVersions, uploaded),
        workers: { web: ["v1", "v3"], ingest: ["v2"] },
      }),
    ).toEqual([
      "web: recorded v1, live v1 and v3",
      "migration: recorded 2.sql, live 3.sql",
      "plugin legistar: recorded 1.0.0 (release), live 1.1.0 (uploaded ffffffffffff)",
    ]);
  });

  test("keeps only names and versions from wrangler's report", () => {
    const report = [
      { type: "wrangler-session", log_file_path: "/home/x" },
      {
        type: "deploy",
        worker_name: "web",
        version_id: "v1",
        targets: ["web.account.workers.dev"],
      },
    ]
      .map((line) => JSON.stringify(line))
      .join("\n");
    expect(deployedVersions(report)).toEqual({ web: "v1" });
  });
});

describe("the workflows", () => {
  const ci = readFileSync(
    join(import.meta.dirname, "../../.github/workflows/ci.yml"),
    "utf8",
  );
  const refresh = readFileSync(
    join(import.meta.dirname, "../../.github/workflows/directory-refresh.yml"),
    "utf8",
  );
  const deploy = ci.slice(ci.indexOf("\n  deploy:"));

  test("only the deploy step gets the production credential", () => {
    expect(ci.split("secrets.")).toHaveLength(2);
    const step = deploy.slice(deploy.indexOf("- run: pnpm deploy:web"));
    expect(step).toContain("secrets.CLOUDFLARE_API_TOKEN");
    const before = deploy.slice(0, deploy.indexOf("- run: pnpm deploy:web"));
    expect(before).toContain("- run: pnpm release:verify");
    expect(before).toContain("name: production");
    expect(before).not.toContain("\n    env:");
  });

  test("a failed check blocks the deploy", () => {
    expect(deploy).toContain("needs: [unit, check]");
    expect(ci).toContain("needs: [static, build, e2e, rehearse]");
    expect(deploy.slice(0, deploy.indexOf("steps:"))).not.toMatch(
      /always\(\)|failure\(\)|continue-on-error/u,
    );
  });

  test("every action is pinned to a commit", () => {
    const uses = [...`${ci}${refresh}`.matchAll(/uses: (?<action>\S+)/gu)];
    expect(uses.length).toBeGreaterThan(10);
    for (const { groups } of uses) {
      expect(groups?.action).toMatch(/@[\da-f]{40}$/u);
    }
  });
});
