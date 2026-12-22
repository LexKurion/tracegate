export interface ToolCallRecord {
  tool: string;
  input: unknown;
  output: unknown;
  latencyMs?: number;
  error?: string;
}

export interface TokenUsage {
  input: number;
  output: number;
  total?: number;
}

export interface TraceFile {
  id: string;
  name: string;
  model: string;
  timestamp?: string;
  latencyMs: number;
  tokens: TokenUsage;
  estimatedCostUsd: number;
  toolCalls: ToolCallRecord[];
  output: unknown;
  metadata?: Record<string, unknown>;
}

export interface TraceRule {
  requiredTools?: string[];
  forbiddenTools?: string[];
  exactToolOrder?: string[];
  requiredOutputKeys?: string[];
  mustMatch?: string[];
  mustNotMatch?: string[];
  maxLatencyMs?: number;
  maxCostUsd?: number;
  maxTokens?: number;
}

export interface DiffThresholds {
  maxLatencyIncreasePct?: number;
  maxCostIncreasePct?: number;
  maxTokenIncreasePct?: number;
  allowToolSequenceChange?: boolean;
}

export interface TraceSuiteConfig {
  defaults?: TraceRule;
  rules?: Record<string, TraceRule>;
  diffThresholds?: DiffThresholds;
}

export interface CheckViolation {
  rule: string;
  message: string;
}

export interface CheckResult {
  id: string;
  name: string;
  file?: string;
  passed: boolean;
  violations: CheckViolation[];
}

export interface DiffResult {
  id: string;
  name: string;
  passed: boolean;
  latencyDeltaPct: number;
  costDeltaPct: number;
  tokenDeltaPct: number;
  toolSequenceChanged: boolean;
  baselineTools: string[];
  candidateTools: string[];
  violations: CheckViolation[];
}

export interface SuiteReport {
  mode: "check" | "diff";
  total: number;
  passed: number;
  failed: number;
  checkResults?: CheckResult[];
  diffResults?: DiffResult[];
}
