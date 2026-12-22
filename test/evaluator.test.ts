import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diffTraceAgainstBaseline, evaluateTrace } from "../src/evaluator.ts";
import { validateTraceFile } from "../src/schema.ts";
import type { TraceFile } from "../src/types.ts";

const sampleTrace: TraceFile = {
  id: "search-and-answer",
  name: "Search docs and answer",
  model: "claude-sonnet-4",
  latencyMs: 1000,
  tokens: { input: 500, output: 200, total: 700 },
  estimatedCostUsd: 0.01,
  toolCalls: [
    { tool: "search_docs", input: { q: "refund" }, output: { hits: 2 } },
    { tool: "read_doc", input: { id: "d1" }, output: { body: "30 days" } },
  ],
  output: { answer: "Refunds are allowed within 30 days.", cited: true },
};

describe("validateTraceFile", () => {
  it("accepts a valid trace and rejects malformed data", () => {
    assert.equal(validateTraceFile(sampleTrace).valid, true);
    const bad = validateTraceFile({ id: "" });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 3);
  });
});

describe("evaluateTrace", () => {
  it("passes when all contract rules are met", () => {
    const res = evaluateTrace(sampleTrace, {
      requiredTools: ["search_docs"],
      forbiddenTools: ["delete_doc"],
      exactToolOrder: ["search_docs", "read_doc"],
      requiredOutputKeys: ["answer", "cited"],
      mustMatch: ["30 days"],
      mustNotMatch: ["credit card"],
      maxLatencyMs: 1500,
      maxCostUsd: 0.02,
      maxTokens: 1000,
    });
    assert.equal(res.passed, true);
    assert.equal(res.violations.length, 0);
  });

  it("reports all violated rules clearly", () => {
    const res = evaluateTrace(sampleTrace, {
      requiredTools: ["missing_tool"],
      forbiddenTools: ["read_doc"],
      exactToolOrder: ["read_doc", "search_docs"],
      requiredOutputKeys: ["missingKey"],
      mustMatch: ["not present"],
      mustNotMatch: ["refunds"],
      maxLatencyMs: 500,
      maxCostUsd: 0.005,
      maxTokens: 100,
    });
    assert.equal(res.passed, false);
    assert.equal(res.violations.length, 9);
  });
});

describe("diffTraceAgainstBaseline", () => {
  it("detects latency, cost, token, and tool sequence regressions", () => {
    const candidate: TraceFile = {
      ...sampleTrace,
      latencyMs: 1600,
      tokens: { input: 900, output: 300, total: 1200 },
      estimatedCostUsd: 0.02,
      toolCalls: [{ tool: "search_docs", input: {}, output: {} }],
    };

    const diff = diffTraceAgainstBaseline(sampleTrace, candidate, {
      maxLatencyIncreasePct: 25,
      maxCostIncreasePct: 20,
      maxTokenIncreasePct: 20,
      allowToolSequenceChange: false,
    });
    assert.equal(diff.passed, false);
    assert.equal(diff.latencyDeltaPct, 60);
    assert.equal(diff.costDeltaPct, 100);
    assert.equal(diff.toolSequenceChanged, true);
    assert.equal(diff.violations.length, 4);
  });
});
