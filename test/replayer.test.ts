import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MockToolReplayer } from "../src/replayer.ts";
import { TraceRecorder } from "../src/sdk.ts";

describe("TraceRecorder & MockToolReplayer", () => {
  it("records tool calls and replays them deterministically offline", async () => {
    const recorder = new TraceRecorder({
      id: "math-flow",
      name: "Recorded flow",
      model: "gpt-4o",
    });

    const sum = await recorder.wrapTool("add", { a: 2, b: 3 }, async () => 5);
    assert.equal(sum, 5);
    recorder.recordToolCall("format", { value: 5 }, "FIVE", 4);

    const trace = recorder.finalize({
      output: "FIVE",
      tokens: { input: 10, output: 5 },
      estimatedCostUsd: 0.001,
    });

    const replayer = new MockToolReplayer(trace);
    assert.equal(replayer.next("add"), 5);
    assert.equal(replayer.next("format"), "FIVE");
    replayer.assertExhausted();

    replayer.reset();
    assert.throws(() => replayer.next("wrong_tool"), /mismatch/);
  });
});
