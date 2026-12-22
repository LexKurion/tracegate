import type { TraceFile } from "./types.ts";

export class MockToolReplayer {
  private readonly trace: TraceFile;
  private cursor = 0;

  constructor(trace: TraceFile) {
    this.trace = trace;
  }

  get remaining(): number {
    return this.trace.toolCalls.length - this.cursor;
  }

  reset(): void {
    this.cursor = 0;
  }

  next(expectedTool?: string, _input?: unknown): unknown {
    if (this.cursor >= this.trace.toolCalls.length) {
      throw new Error(
        `Unexpected tool call "${expectedTool ?? "unknown"}" — trace "${this.trace.id}" has no more recorded calls`,
      );
    }

    const record = this.trace.toolCalls[this.cursor];
    if (expectedTool && record.tool !== expectedTool) {
      throw new Error(
        `Tool replay mismatch at index ${this.cursor}: expected "${expectedTool}", recorded "${record.tool}"`,
      );
    }

    this.cursor += 1;
    if (record.error) {
      throw new Error(record.error);
    }
    return record.output;
  }

  assertExhausted(): void {
    if (this.remaining > 0) {
      const pending = this.trace.toolCalls
        .slice(this.cursor)
        .map((c) => c.tool)
        .join(", ");
      throw new Error(
        `Trace "${this.trace.id}" still has ${this.remaining} unconsumed tool call(s): [${pending}]`,
      );
    }
  }
}
