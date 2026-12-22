import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { TokenUsage, ToolCallRecord, TraceFile } from "./types.ts";

export interface RecorderOptions {
  id: string;
  name: string;
  model: string;
  metadata?: Record<string, unknown>;
}

export class TraceRecorder {
  private readonly options: RecorderOptions;
  private readonly startedAt: number;
  private readonly toolCalls: ToolCallRecord[] = [];

  constructor(options: RecorderOptions) {
    this.options = options;
    this.startedAt = Date.now();
  }

  recordToolCall(
    tool: string,
    input: unknown,
    output: unknown,
    latencyMs?: number,
    error?: string,
  ): void {
    this.toolCalls.push({ tool, input, output, latencyMs, error });
  }

  async wrapTool<T>(
    tool: string,
    input: unknown,
    fn: () => Promise<T>,
  ): Promise<T> {
    const t0 = Date.now();
    try {
      const out = await fn();
      this.recordToolCall(tool, input, out, Date.now() - t0);
      return out;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.recordToolCall(tool, input, null, Date.now() - t0, message);
      throw err;
    }
  }

  finalize(params: {
    output: unknown;
    tokens: TokenUsage;
    estimatedCostUsd: number;
    latencyMs?: number;
  }): TraceFile {
    return {
      id: this.options.id,
      name: this.options.name,
      model: this.options.model,
      timestamp: new Date().toISOString(),
      latencyMs: params.latencyMs ?? Date.now() - this.startedAt,
      tokens: {
        input: params.tokens.input,
        output: params.tokens.output,
        total: params.tokens.total ?? params.tokens.input + params.tokens.output,
      },
      estimatedCostUsd: params.estimatedCostUsd,
      toolCalls: [...this.toolCalls],
      output: params.output,
      metadata: this.options.metadata,
    };
  }

  saveToFile(filePath: string, trace: TraceFile): void {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, `${JSON.stringify(trace, null, 2)}\n`, "utf8");
  }
}
