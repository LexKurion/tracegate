import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { validateSuiteConfig } from "../src/config.ts";
import { evaluateTrace } from "../src/evaluator.ts";
import type { TraceFile } from "../src/types.ts";

const CLI = resolve("bin/tracegate.ts");

const trace: TraceFile = {
  id: "t1",
  name: "Test trace",
  model: "claude-sonnet-4",
  latencyMs: 100,
  tokens: { input: 10, output: 10, total: 20 },
  estimatedCostUsd: 0.001,
  toolCalls: [],
  output: {},
};

describe("TraceGate hardening", () => {
  it("does not allow prototype properties to satisfy requiredOutputKeys", () => {
    const res = evaluateTrace(trace, { requiredOutputKeys: ["toString", "constructor"] });
    assert.equal(res.passed, false);
    assert.equal(res.violations.length, 2);
  });

  it("rejects unknown config keys, negative thresholds, and invalid regexes", () => {
    assert.throws(() => validateSuiteConfig({ unknownKey: true }), /Unknown top-level key/);
    assert.throws(
      () => validateSuiteConfig({ defaults: { mustMatch: ["[unclosed"] } }),
      /invalid regex/,
    );
    assert.throws(
      () => validateSuiteConfig({ diffThresholds: { maxLatencyIncreasePct: -5 } }),
      /non-negative finite number/,
    );
    assert.ok(validateSuiteConfig({ defaults: { maxLatencyMs: 500, mustMatch: ["ok"] } }));
  });

  it("fails on empty traces directory and supports --flag=value syntax", () => {
    const dir = mkdtempSync(join(tmpdir(), "tracegate-hardening-"));
    try {
      const empty = spawnSync(process.execPath, [CLI, "check", `--traces=${dir}`], {
        encoding: "utf8",
      });
      assert.equal(empty.status, 1);
      assert.ok(empty.stderr.includes("No trace JSON files found"));

      const badCfg = join(dir, "bad.json");
      writeFileSync(badCfg, JSON.stringify({ typo: 123 }), "utf8");
      const cfgRes = spawnSync(
        process.execPath,
        [CLI, "check", `--config=${badCfg}`, `--traces=${dir}`, "--format=json"],
        { encoding: "utf8" },
      );
      assert.equal(cfgRes.status, 1);
      assert.ok(cfgRes.stderr.includes("Unknown top-level key"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
