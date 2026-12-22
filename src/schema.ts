import type { TraceFile } from "./types.ts";

export interface ValidationOutcome {
  valid: boolean;
  errors: string[];
}

export function validateTraceFile(data: unknown): ValidationOutcome {
  const errors: string[] = [];
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, errors: ["Trace root must be a JSON object"] };
  }

  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== "string" || obj.id.trim().length === 0) {
    errors.push('Field "id" must be a non-empty string');
  }
  if (typeof obj.name !== "string" || obj.name.trim().length === 0) {
    errors.push('Field "name" must be a non-empty string');
  }
  if (typeof obj.model !== "string" || obj.model.trim().length === 0) {
    errors.push('Field "model" must be a non-empty string');
  }
  if (typeof obj.latencyMs !== "number" || !Number.isFinite(obj.latencyMs) || obj.latencyMs < 0) {
    errors.push('Field "latencyMs" must be a non-negative finite number');
  }
  if (
    typeof obj.estimatedCostUsd !== "number" ||
    !Number.isFinite(obj.estimatedCostUsd) ||
    obj.estimatedCostUsd < 0
  ) {
    errors.push('Field "estimatedCostUsd" must be a non-negative finite number');
  }

  if (obj.tokens === null || typeof obj.tokens !== "object" || Array.isArray(obj.tokens)) {
    errors.push('Field "tokens" must be an object with numeric "input" and "output"');
  } else {
    const tokens = obj.tokens as Record<string, unknown>;
    if (typeof tokens.input !== "number" || tokens.input < 0) {
      errors.push('Field "tokens.input" must be a non-negative number');
    }
    if (typeof tokens.output !== "number" || tokens.output < 0) {
      errors.push('Field "tokens.output" must be a non-negative number');
    }
  }

  if (!Array.isArray(obj.toolCalls)) {
    errors.push('Field "toolCalls" must be an array');
  } else {
    obj.toolCalls.forEach((tc, idx) => {
      if (tc === null || typeof tc !== "object" || Array.isArray(tc)) {
        errors.push(`toolCalls[${idx}] must be an object`);
        return;
      }
      const rec = tc as Record<string, unknown>;
      if (typeof rec.tool !== "string" || rec.tool.trim().length === 0) {
        errors.push(`toolCalls[${idx}].tool must be a non-empty string`);
      }
    });
  }

  if (!("output" in obj)) {
    errors.push('Field "output" is required');
  }

  return { valid: errors.length === 0, errors };
}

export function getTotalTokens(trace: TraceFile): number {
  return trace.tokens.total ?? trace.tokens.input + trace.tokens.output;
}
