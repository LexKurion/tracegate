#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateSuiteConfig } from "../src/config.ts";
import { diffTraceAgainstBaseline, evaluateTrace } from "../src/evaluator.ts";
import { formatGithubMarkdown, formatJson, formatTerminal } from "../src/reporter.ts";
import { validateTraceFile } from "../src/schema.ts";
import type {
  CheckResult,
  DiffResult,
  SuiteReport,
  TraceFile,
  TraceRule,
  TraceSuiteConfig,
} from "../src/types.ts";

function printHelp(): void {
  console.log(`tracegate — Git-Native AI & MCP Regression Tester (LexKurion)

Usage:
  tracegate init [--dir .]
  tracegate check [--config tracegate.config.json] [--traces traces] [--format terminal|json|github-md]
  tracegate diff --baseline <dir> --candidate <dir> [--config tracegate.config.json] [--format terminal|json|github-md]
  tracegate --help
`);
}

function getFlag(args: string[], flag: string): string | undefined {
  const prefix = `${flag}=`;
  for (let i = 0; i < args.length; i += 1) {
    let value: string | undefined;
    if (args[i] === flag) value = args[i + 1];
    else if (args[i].startsWith(prefix)) value = args[i].slice(prefix.length);
    else continue;
    if (!value || value.startsWith("--")) throw new Error(`${flag} needs a value`);
    return value;
  }
  return undefined;
}

function loadTraceDir(dirPath: string): Array<{ file: string; trace: TraceFile }> {
  const abs = resolve(dirPath);
  const files = readdirSync(abs)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const loaded: Array<{ file: string; trace: TraceFile }> = [];
  for (const file of files) {
    const full = join(abs, file);
    const parsed = JSON.parse(readFileSync(full, "utf8")) as unknown;
    const outcome = validateTraceFile(parsed);
    if (!outcome.valid) {
      throw new Error(`Invalid trace file ${full}: ${outcome.errors.join("; ")}`);
    }
    loaded.push({ file, trace: parsed as TraceFile });
  }
  return loaded;
}

function formatReport(report: SuiteReport, format: string): string {
  if (format === "json") return formatJson(report);
  if (format === "github-md") return formatGithubMarkdown(report);
  return formatTerminal(report);
}

function mergeRules(base?: TraceRule, override?: TraceRule): TraceRule {
  return { ...base, ...override };
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    printHelp();
    return;
  }

  const command = argv[0];

  if (command === "init") {
    const targetDir = resolve(getFlag(argv, "--dir") ?? ".");
    const tracesDir = join(targetDir, "traces");
    mkdirSync(tracesDir, { recursive: true });

    const configPath = join(targetDir, "tracegate.config.json");
    const sampleTracePath = join(tracesDir, "lookup-order.trace.json");

    if (!existsSync(configPath)) {
      const config: TraceSuiteConfig = {
        defaults: {
          maxLatencyMs: 3000,
          maxCostUsd: 0.05,
          maxTokens: 4000,
        },
        rules: {
          "lookup-order": {
            requiredTools: ["get_order"],
            forbiddenTools: ["delete_order"],
            requiredOutputKeys: ["status", "summary"],
          },
        },
        diffThresholds: {
          maxLatencyIncreasePct: 25,
          maxCostIncreasePct: 20,
          maxTokenIncreasePct: 20,
          allowToolSequenceChange: false,
        },
      };
      writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
    }

    if (!existsSync(sampleTracePath)) {
      const sampleTrace: TraceFile = {
        id: "lookup-order",
        name: "Customer order lookup",
        model: "claude-sonnet-4",
        timestamp: new Date().toISOString(),
        latencyMs: 820,
        tokens: { input: 340, output: 120, total: 460 },
        estimatedCostUsd: 0.0042,
        toolCalls: [
          {
            tool: "get_order",
            input: { orderId: "ORD-1042" },
            output: { orderId: "ORD-1042", status: "shipped" },
            latencyMs: 140,
          },
        ],
        output: { status: "shipped", summary: "Order ORD-1042 has shipped." },
      };
      writeFileSync(sampleTracePath, `${JSON.stringify(sampleTrace, null, 2)}\n`, "utf8");
    }

    console.log(`Initialized TraceGate in ${targetDir}`);
    return;
  }

  const configPath =
    getFlag(argv, "--config") ??
    (existsSync("tracegate.config.json") ? "tracegate.config.json" : undefined);
  let config: TraceSuiteConfig = {};
  if (configPath) {
    const resolvedConfig = resolve(configPath);
    if (!existsSync(resolvedConfig)) {
      throw new Error(`Config file not found: ${resolvedConfig}`);
    }
    config = validateSuiteConfig(JSON.parse(readFileSync(resolvedConfig, "utf8")) as unknown);
  }
  const format = getFlag(argv, "--format") ?? "terminal";

  if (command === "check") {
    const tracesDir = getFlag(argv, "--traces") ?? "traces";
    const items = loadTraceDir(tracesDir);
    if (items.length === 0) {
      throw new Error(`No trace JSON files found in ${resolve(tracesDir)}`);
    }
    const results: CheckResult[] = items.map(({ file, trace }) => {
      const override =
        config.rules && Object.hasOwn(config.rules, trace.id)
          ? config.rules[trace.id]
          : undefined;
      const rule = mergeRules(config.defaults, override);
      return evaluateTrace(trace, rule, file);
    });
    const failed = results.filter((r) => !r.passed).length;
    const report: SuiteReport = {
      mode: "check",
      total: results.length,
      passed: results.length - failed,
      failed,
      checkResults: results,
    };
    console.log(formatReport(report, format));
    process.exitCode = failed > 0 ? 1 : 0;
    return;
  }

  if (command === "diff") {
    const baselineDir = getFlag(argv, "--baseline");
    const candidateDir = getFlag(argv, "--candidate");
    if (!baselineDir || !candidateDir) {
      console.error("Usage: tracegate diff --baseline <dir> --candidate <dir> [--config file] [--format ...]");
      process.exitCode = 1;
      return;
    }
    const baselineItems = loadTraceDir(baselineDir);
    const candidateItems = loadTraceDir(candidateDir);
    if (candidateItems.length === 0) {
      throw new Error(`No candidate trace JSON files found in ${resolve(candidateDir)}`);
    }
    const baselineMap = new Map(baselineItems.map((b) => [b.trace.id, b.trace]));

    const diffResults: DiffResult[] = [];
    for (const { trace: candidate } of candidateItems) {
      const baseline = baselineMap.get(candidate.id);
      if (!baseline) {
        diffResults.push({
          id: candidate.id,
          name: candidate.name,
          passed: false,
          latencyDeltaPct: 0,
          costDeltaPct: 0,
          tokenDeltaPct: 0,
          toolSequenceChanged: false,
          baselineTools: [],
          candidateTools: candidate.toolCalls.map((t) => t.tool),
          violations: [{ rule: "missingBaseline", message: `No baseline trace found for "${candidate.id}"` }],
        });
        continue;
      }
      diffResults.push(diffTraceAgainstBaseline(baseline, candidate, config.diffThresholds));
    }

    const candidateIds = new Set(candidateItems.map((c) => c.trace.id));
    for (const { trace: baseline } of baselineItems) {
      if (candidateIds.has(baseline.id)) continue;
      diffResults.push({
        id: baseline.id,
        name: baseline.name,
        passed: false,
        latencyDeltaPct: 0,
        costDeltaPct: 0,
        tokenDeltaPct: 0,
        toolSequenceChanged: false,
        baselineTools: baseline.toolCalls.map((t) => t.tool),
        candidateTools: [],
        violations: [{ rule: "missingCandidate", message: `No candidate trace found for baseline "${baseline.id}"` }],
      });
    }

    const failed = diffResults.filter((r) => !r.passed).length;
    const report: SuiteReport = {
      mode: "diff",
      total: diffResults.length,
      passed: diffResults.length - failed,
      failed,
      diffResults,
    };
    console.log(formatReport(report, format));
    process.exitCode = failed > 0 ? 1 : 0;
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

try {
  main();
} catch (err: unknown) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
