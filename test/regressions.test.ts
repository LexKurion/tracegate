import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/tracegate.ts", import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 10_000 });

describe("CLI regressions", () => {
  it("diff fails when the candidate run lost a baseline trace", () => {
    const dir = mkdtempSync(join(tmpdir(), "tracegate-"));
    try {
      assert.equal(run("init", "--dir", dir).status, 0);
      const baseline = join(dir, "traces");
      const candidate = join(dir, "candidate");
      mkdirSync(candidate);
      const file = "lookup-order.trace.json";
      copyFileSync(join(baseline, file), join(candidate, file));
      assert.equal(run("diff", "--baseline", baseline, "--candidate", candidate).status, 0);

      const second = { ...JSON.parse(readFileSync(join(baseline, file), "utf8")), id: "refund" };
      writeFileSync(join(baseline, "refund.trace.json"), JSON.stringify(second));
      const res = run("diff", "--baseline", baseline, "--candidate", candidate);
      assert.equal(res.status, 1);
      assert.match(res.stdout, /No candidate trace found for baseline "refund"/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects an option without a value", () => {
    for (const args of [["--config"], ["--config="], ["--config", "--traces"]]) {
      const res = run("check", ...args);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /--config needs a value/);
    }
  });
});
