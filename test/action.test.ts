import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

const ACTION_PATH = resolve(".");
const ACTION_YML = join(ACTION_PATH, "action.yml");

interface ParsedStep {
  env: Record<string, string>;
  run: string;
}

function parseActionStep(ymlPath: string): ParsedStep {
  const lines = readFileSync(ymlPath, "utf8").split("\n");
  const env: Record<string, string> = {};
  const runLines: string[] = [];
  let section: "none" | "env" | "run" = "none";
  let runIndent = 0;

  for (const line of lines) {
    if (section === "run") {
      if (line.trim() === "") {
        runLines.push("");
        continue;
      }
      const indent = line.length - line.trimStart().length;
      if (indent < runIndent) {
        section = "none";
      } else {
        runLines.push(line.slice(runIndent));
        continue;
      }
    }

    if (/^\s{6}env:\s*$/.test(line)) {
      section = "env";
      continue;
    }
    if (/^\s{6}run:\s*\|\s*$/.test(line)) {
      section = "run";
      runIndent = 8;
      continue;
    }
    if (section === "env") {
      const m = line.match(/^\s{8}([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
      if (m) {
        env[m[1]] = m[2].trim();
      } else if (line.trim() !== "") {
        section = "none";
      }
    }
  }

  return { env, run: runLines.join("\n") };
}

function substitute(template: string, inputs: Record<string, string>): string {
  return template.replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_match, expr: string) => {
    if (expr === "github.action_path") return ACTION_PATH;
    if (expr.startsWith("inputs.")) {
      const key = expr.slice("inputs.".length);
      return inputs[key] ?? "";
    }
    return "";
  });
}

function runAction(inputs: Record<string, string>, cwd: string, summaryFile: string) {
  const step = parseActionStep(ACTION_YML);
  const fullInputs: Record<string, string> = {
    mode: "check",
    config: "",
    traces: "traces",
    baseline: "",
    candidate: "",
    ...inputs,
  };
  const script = substitute(step.run, fullInputs);
  const stepEnv: NodeJS.ProcessEnv = {
    ...process.env,
    GITHUB_STEP_SUMMARY: summaryFile,
  };
  for (const [k, v] of Object.entries(step.env)) {
    stepEnv[k] = substitute(v, fullInputs);
  }

  return spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    cwd,
    env: stepEnv,
    encoding: "utf8",
  });
}

function writeSampleTrace(dir: string, id: string, latencyMs: number): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${id}.trace.json`),
    JSON.stringify({
      id,
      name: `Trace ${id}`,
      model: "claude-sonnet-4",
      latencyMs,
      tokens: { input: 100, output: 50, total: 150 },
      estimatedCostUsd: 0.002,
      toolCalls: [{ tool: "lookup", input: {}, output: { ok: true } }],
      output: { ok: true },
    }),
    "utf8",
  );
}

describe("tracegate action.yml", () => {
  it("does not interpolate ${{ }} directly inside run:", () => {
    const step = parseActionStep(ACTION_YML);
    assert.ok(!step.run.includes("${{"), "run: block must pass inputs via env: instead of ${{ }}");
  });

  it("passes a valid check and writes the report to GITHUB_STEP_SUMMARY", () => {
    const dir = mkdtempSync(join(tmpdir(), "tg-action-pass-"));
    const summaryFile = join(dir, "summary.md");
    try {
      const tracesDir = join(dir, "traces");
      writeSampleTrace(tracesDir, "ok-1", 100);
      const res = runAction({ mode: "check", traces: tracesDir }, dir, summaryFile);
      assert.equal(res.status, 0, res.stdout + res.stderr);
      assert.ok(res.stdout.includes("## TraceGate `check` — PASS"));
      assert.ok(readFileSync(summaryFile, "utf8").includes("## TraceGate `check` — PASS"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("preserves stdout report and GITHUB_STEP_SUMMARY when check fails under bash -eo pipefail", () => {
    const dir = mkdtempSync(join(tmpdir(), "tg-action-fail-check-"));
    const summaryFile = join(dir, "summary.md");
    try {
      const tracesDir = join(dir, "traces");
      writeSampleTrace(tracesDir, "slow-1", 5000);
      const cfg = join(dir, "tracegate.config.json");
      writeFileSync(cfg, JSON.stringify({ defaults: { maxLatencyMs: 500 } }), "utf8");

      const res = runAction({ mode: "check", config: cfg, traces: tracesDir }, dir, summaryFile);
      assert.notEqual(res.status, 0);
      assert.ok(res.stdout.includes("## TraceGate `check` — FAIL"), `missing report in stdout: ${res.stdout}`);
      assert.ok(existsSync(summaryFile), "GITHUB_STEP_SUMMARY was not written on failure");
      assert.ok(readFileSync(summaryFile, "utf8").includes("## TraceGate `check` — FAIL"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("preserves stdout report and GITHUB_STEP_SUMMARY when diff fails under bash -eo pipefail", () => {
    const dir = mkdtempSync(join(tmpdir(), "tg-action-fail-diff-"));
    const summaryFile = join(dir, "summary.md");
    try {
      const baseDir = join(dir, "base");
      const candDir = join(dir, "cand");
      writeSampleTrace(baseDir, "d1", 100);
      writeSampleTrace(candDir, "d1", 900);

      const res = runAction(
        { mode: "diff", baseline: baseDir, candidate: candDir },
        dir,
        summaryFile,
      );
      assert.notEqual(res.status, 0);
      assert.ok(res.stdout.includes("## TraceGate `diff` — FAIL"), `missing diff report in stdout: ${res.stdout}`);
      assert.ok(existsSync(summaryFile), "GITHUB_STEP_SUMMARY was not written on diff failure");
      assert.ok(readFileSync(summaryFile, "utf8").includes("## TraceGate `diff` — FAIL"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not execute command injection payloads in inputs", () => {
    const dir = mkdtempSync(join(tmpdir(), "tg-action-inj-"));
    const summaryFile = join(dir, "summary.md");
    const marker = join(dir, "hacked");
    try {
      runAction({ mode: "check", traces: `$(touch ${marker})` }, dir, summaryFile);
      assert.equal(existsSync(marker), false, "command injection executed!");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
