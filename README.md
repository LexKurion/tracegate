# @lexkurion/tracegate

Git-native **AI & MCP regression tester for CI/CD**. Store agent/MCP traces as plain JSON fixtures in Git, enforce tool/schema/cost contracts on every PR, diff against baseline runs, and replay tool calls offline — with zero dependencies.

## Why It Exists

Prompt tweaks, model upgrades, and MCP tool schema changes silently break production AI workflows. Heavy cloud observability platforms force lock-in and manual dashboard checks. `tracegate` runs directly inside GitHub Actions and exits non-zero when a regression happens.

## Features

- **Trace Schema Validation:** Verifies well-formed JSON trace fixtures (`id`, `model`, `latencyMs`, `tokens`, `estimatedCostUsd`, `toolCalls`, `output`).
- **Contract Evaluation:** Assert `requiredTools`, `forbiddenTools`, `exactToolOrder`, `requiredOutputKeys`, regex `mustMatch` / `mustNotMatch`, and latency/cost/token ceilings.
- **Baseline Diffing:** Compare candidate runs vs. Git baselines and flag percentage regressions or unexpected tool-sequence drift. A baseline trace missing from the candidate run fails the diff.
- **Offline Replay & Recording SDK:** `TraceRecorder` captures live tool calls into `.trace.json` files; `MockToolReplayer` replays them deterministically in unit tests.
- **CI-Ready Outputs:** Terminal, JSON, and GitHub Actions Markdown summaries (`action.yml` included).

## Quickstart

Requires **Node.js >=22.18.0**.

### Via npm / npx

```bash
npm install -D @lexkurion/tracegate

# 1. Create starter config and sample trace
npx @lexkurion/tracegate init

# 2. Validate trace contracts
npx @lexkurion/tracegate check --config tracegate.config.json --traces traces

# 3. Diff candidate runs against baseline
npx @lexkurion/tracegate diff --baseline traces --candidate candidate-traces --format github-md
```

### Programmatic Usage

```ts
import { evaluateTrace, diffTraceAgainstBaseline, MockToolReplayer } from "@lexkurion/tracegate";
```

### From source

```bash
node ./bin/tracegate.ts init
node ./bin/tracegate.ts check --config tracegate.config.json --traces traces
node ./bin/tracegate.ts diff --baseline traces --candidate candidate-traces --format github-md
```

## GitHub Actions

```yaml
- uses: LexKurion/tracegate@v0.1.1
  with:
    mode: check
    config: tracegate.config.json
    traces: traces
```

## Testing

```bash
node --test
```

## Sponsor LexKurion

If `tracegate` catches regressions before they hit production, consider sponsoring at [github.com/sponsors/lexkurion](https://github.com/sponsors/lexkurion). Corporate tiers: `sponsors@lexkurion.com`.

## Repository & License

- GitHub: [github.com/LexKurion/tracegate](https://github.com/LexKurion/tracegate)
- MIT © 2026 [LexKurion](https://lexkurion.com)
