import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

const CLI = resolve("bin/tracegate.ts");

describe("tracegate CLI", () => {
  it("initializes, checks, and diffs traces cleanly", () => {
    const dir = mkdtempSync(join(tmpdir(), "tracegate-cli-"));
    try {
      const init = spawnSync(process.execPath, [CLI, "init", "--dir", dir], { encoding: "utf8" });
      assert.equal(init.status, 0, init.stderr);

      const check = spawnSync(
        process.execPath,
        [
          CLI,
          "check",
          "--config",
          join(dir, "tracegate.config.json"),
          "--traces",
          join(dir, "traces"),
          "--format",
          "github-md",
        ],
        { encoding: "utf8" },
      );
      assert.equal(check.status, 0, check.stdout + check.stderr);
      assert.ok(check.stdout.includes("## TraceGate `check` — PASS"));

      // Create a regressed candidate trace
      const candidateDir = join(dir, "candidate");
      spawnSync(process.execPath, [CLI, "init", "--dir", candidateDir], { encoding: "utf8" });
      const tracePath = join(candidateDir, "traces", "lookup-order.trace.json");
      const trace = JSON.parse(readFileSync(tracePath, "utf8")) as { latencyMs: number };
      trace.latencyMs = 5000;
      writeFileSync(tracePath, JSON.stringify(trace, null, 2), "utf8");

      const diff = spawnSync(
        process.execPath,
        [
          CLI,
          "diff",
          "--baseline",
          join(dir, "traces"),
          "--candidate",
          join(candidateDir, "traces"),
          "--config",
          join(dir, "tracegate.config.json"),
          "--format",
          "json",
        ],
        { encoding: "utf8" },
      );
      assert.equal(diff.status, 1);
      const report = JSON.parse(diff.stdout) as { failed: number };
      assert.equal(report.failed, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
