import { getTotalTokens } from "./schema.ts";
import type {
  CheckResult,
  CheckViolation,
  DiffResult,
  DiffThresholds,
  TraceFile,
  TraceRule,
} from "./types.ts";

function stringifyOutput(output: unknown): string {
  if (typeof output === "string") return output;
  try {
    return JSON.stringify(output);
  } catch {
    return String(output);
  }
}

function pctDelta(baseline: number, candidate: number): number {
  if (baseline === 0) {
    return candidate === 0 ? 0 : 100;
  }
  return Number((((candidate - baseline) / baseline) * 100).toFixed(2));
}

export function evaluateTrace(
  trace: TraceFile,
  rule: TraceRule = {},
  file?: string,
): CheckResult {
  const violations: CheckViolation[] = [];
  const calledTools = trace.toolCalls.map((tc) => tc.tool);
  const calledSet = new Set(calledTools);
  const outputText = stringifyOutput(trace.output);
  const totalTokens = getTotalTokens(trace);

  for (const required of rule.requiredTools ?? []) {
    if (!calledSet.has(required)) {
      violations.push({
        rule: "requiredTools",
        message: `Expected tool "${required}" was not called (called: [${calledTools.join(", ")}])`,
      });
    }
  }

  for (const forbidden of rule.forbiddenTools ?? []) {
    if (calledSet.has(forbidden)) {
      violations.push({
        rule: "forbiddenTools",
        message: `Forbidden tool "${forbidden}" was called`,
      });
    }
  }

  if (rule.exactToolOrder) {
    const matches =
      rule.exactToolOrder.length === calledTools.length &&
      rule.exactToolOrder.every((tool, i) => calledTools[i] === tool);
    if (!matches) {
      violations.push({
        rule: "exactToolOrder",
        message: `Expected tool order [${rule.exactToolOrder.join(" -> ")}], got [${calledTools.join(" -> ")}]`,
      });
    }
  }

  if (rule.requiredOutputKeys && rule.requiredOutputKeys.length > 0) {
    if (trace.output === null || typeof trace.output !== "object" || Array.isArray(trace.output)) {
      violations.push({
        rule: "requiredOutputKeys",
        message: `Output must be a JSON object containing keys: ${rule.requiredOutputKeys.join(", ")}`,
      });
    } else {
      const obj = trace.output as Record<string, unknown>;
      for (const key of rule.requiredOutputKeys) {
        if (!Object.hasOwn(obj, key)) {
          violations.push({
            rule: "requiredOutputKeys",
            message: `Output JSON missing required key "${key}"`,
          });
        }
      }
    }
  }

  for (const pattern of rule.mustMatch ?? []) {
    const re = new RegExp(pattern, "i");
    if (!re.test(outputText)) {
      violations.push({
        rule: "mustMatch",
        message: `Output did not match required pattern /${pattern}/i`,
      });
    }
  }

  for (const pattern of rule.mustNotMatch ?? []) {
    const re = new RegExp(pattern, "i");
    if (re.test(outputText)) {
      violations.push({
        rule: "mustNotMatch",
        message: `Output matched forbidden pattern /${pattern}/i`,
      });
    }
  }

  if (rule.maxLatencyMs !== undefined && trace.latencyMs > rule.maxLatencyMs) {
    violations.push({
      rule: "maxLatencyMs",
      message: `Latency ${trace.latencyMs}ms exceeded max ${rule.maxLatencyMs}ms`,
    });
  }

  if (rule.maxCostUsd !== undefined && trace.estimatedCostUsd > rule.maxCostUsd) {
    violations.push({
      rule: "maxCostUsd",
      message: `Cost $${trace.estimatedCostUsd.toFixed(4)} exceeded max $${rule.maxCostUsd.toFixed(4)}`,
    });
  }

  if (rule.maxTokens !== undefined && totalTokens > rule.maxTokens) {
    violations.push({
      rule: "maxTokens",
      message: `Total tokens ${totalTokens} exceeded max ${rule.maxTokens}`,
    });
  }

  return {
    id: trace.id,
    name: trace.name,
    file,
    passed: violations.length === 0,
    violations,
  };
}

export function diffTraceAgainstBaseline(
  baseline: TraceFile,
  candidate: TraceFile,
  thresholds: DiffThresholds = {},
): DiffResult {
  const violations: CheckViolation[] = [];
  const latencyDeltaPct = pctDelta(baseline.latencyMs, candidate.latencyMs);
  const costDeltaPct = pctDelta(baseline.estimatedCostUsd, candidate.estimatedCostUsd);
  const tokenDeltaPct = pctDelta(getTotalTokens(baseline), getTotalTokens(candidate));

  const baselineTools = baseline.toolCalls.map((t) => t.tool);
  const candidateTools = candidate.toolCalls.map((t) => t.tool);
  const toolSequenceChanged =
    baselineTools.length !== candidateTools.length ||
    baselineTools.some((tool, i) => candidateTools[i] !== tool);

  const maxLat = thresholds.maxLatencyIncreasePct ?? 25;
  const maxCost = thresholds.maxCostIncreasePct ?? 20;
  const maxTok = thresholds.maxTokenIncreasePct ?? 20;

  if (latencyDeltaPct > maxLat) {
    violations.push({
      rule: "maxLatencyIncreasePct",
      message: `Latency increased +${latencyDeltaPct}% (threshold: +${maxLat}%)`,
    });
  }
  if (costDeltaPct > maxCost) {
    violations.push({
      rule: "maxCostIncreasePct",
      message: `Cost increased +${costDeltaPct}% (threshold: +${maxCost}%)`,
    });
  }
  if (tokenDeltaPct > maxTok) {
    violations.push({
      rule: "maxTokenIncreasePct",
      message: `Tokens increased +${tokenDeltaPct}% (threshold: +${maxTok}%)`,
    });
  }
  if (toolSequenceChanged && !thresholds.allowToolSequenceChange) {
    violations.push({
      rule: "toolSequenceChanged",
      message: `Tool sequence changed: [${baselineTools.join(" -> ")}] vs [${candidateTools.join(" -> ")}]`,
    });
  }

  return {
    id: candidate.id,
    name: candidate.name,
    passed: violations.length === 0,
    latencyDeltaPct,
    costDeltaPct,
    tokenDeltaPct,
    toolSequenceChanged,
    baselineTools,
    candidateTools,
    violations,
  };
}
