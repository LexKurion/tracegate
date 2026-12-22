import type { TraceSuiteConfig } from "./types.ts";

const ALLOWED_TOP_KEYS = new Set(["defaults", "rules", "diffThresholds"]);
const ALLOWED_RULE_KEYS = new Set([
  "requiredTools",
  "forbiddenTools",
  "exactToolOrder",
  "requiredOutputKeys",
  "mustMatch",
  "mustNotMatch",
  "maxLatencyMs",
  "maxCostUsd",
  "maxTokens",
]);
const ALLOWED_THRESHOLD_KEYS = new Set([
  "maxLatencyIncreasePct",
  "maxCostIncreasePct",
  "maxTokenIncreasePct",
  "allowToolSequenceChange",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validateRule(rule: unknown, label: string, errors: string[]): void {
  if (!isPlainObject(rule)) {
    errors.push(`${label} must be an object`);
    return;
  }
  for (const key of Object.keys(rule)) {
    if (!ALLOWED_RULE_KEYS.has(key)) {
      errors.push(`Unknown rule key "${label}.${key}"`);
    }
  }
  for (const arrKey of ["requiredTools", "forbiddenTools", "exactToolOrder", "requiredOutputKeys"] as const) {
    const val = rule[arrKey];
    if (val !== undefined && (!Array.isArray(val) || !val.every((s) => typeof s === "string"))) {
      errors.push(`${label}.${arrKey} must be an array of strings`);
    }
  }
  for (const reKey of ["mustMatch", "mustNotMatch"] as const) {
    const val = rule[reKey];
    if (val === undefined) continue;
    if (!Array.isArray(val) || !val.every((s) => typeof s === "string")) {
      errors.push(`${label}.${reKey} must be an array of regex strings`);
      continue;
    }
    for (const pattern of val) {
      try {
        new RegExp(pattern, "i");
      } catch {
        errors.push(`${label}.${reKey} contains invalid regex "${pattern}"`);
      }
    }
  }
  for (const numKey of ["maxLatencyMs", "maxCostUsd", "maxTokens"] as const) {
    const val = rule[numKey];
    if (val !== undefined && !isNonNegativeNumber(val)) {
      errors.push(`${label}.${numKey} must be a non-negative finite number`);
    }
  }
}

export function validateSuiteConfig(input: unknown): TraceSuiteConfig {
  const errors: string[] = [];
  if (!isPlainObject(input)) {
    throw new Error("Invalid TraceGate config: root must be a JSON object");
  }

  for (const key of Object.keys(input)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      errors.push(`Unknown top-level key "${key}"`);
    }
  }

  if (input.defaults !== undefined) {
    validateRule(input.defaults, "defaults", errors);
  }

  if (input.rules !== undefined) {
    if (!isPlainObject(input.rules)) {
      errors.push('Field "rules" must be an object mapping trace IDs to rule objects');
    } else {
      for (const [id, rule] of Object.entries(input.rules)) {
        validateRule(rule, `rules.${id}`, errors);
      }
    }
  }

  if (input.diffThresholds !== undefined) {
    if (!isPlainObject(input.diffThresholds)) {
      errors.push('Field "diffThresholds" must be an object');
    } else {
      for (const key of Object.keys(input.diffThresholds)) {
        if (!ALLOWED_THRESHOLD_KEYS.has(key)) {
          errors.push(`Unknown key "diffThresholds.${key}"`);
        }
      }
      for (const pctKey of ["maxLatencyIncreasePct", "maxCostIncreasePct", "maxTokenIncreasePct"] as const) {
        const val = input.diffThresholds[pctKey];
        if (val !== undefined && !isNonNegativeNumber(val)) {
          errors.push(`diffThresholds.${pctKey} must be a non-negative finite number`);
        }
      }
      if (
        input.diffThresholds.allowToolSequenceChange !== undefined &&
        typeof input.diffThresholds.allowToolSequenceChange !== "boolean"
      ) {
        errors.push("diffThresholds.allowToolSequenceChange must be a boolean");
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid TraceGate config:\n  - ${errors.join("\n  - ")}`);
  }

  return input as unknown as TraceSuiteConfig;
}
