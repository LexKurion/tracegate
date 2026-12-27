import type { SuiteReport } from "./types.ts";

export function formatTerminal(report: SuiteReport): string {
  const lines: string[] = [];
  lines.push(
    `TraceGate (${report.mode}) — ${report.passed}/${report.total} passed, ${report.failed} failed`,
  );

  if (report.checkResults) {
    for (const r of report.checkResults) {
      const badge = r.passed ? "PASS" : "FAIL";
      lines.push(`  [${badge}] ${r.id} (${r.name})`);
      for (const v of r.violations) {
        lines.push(`         - ${v.rule}: ${v.message}`);
      }
    }
  }

  if (report.diffResults) {
    for (const r of report.diffResults) {
      const badge = r.passed ? "PASS" : "FAIL";
      lines.push(
        `  [${badge}] ${r.id} — latency ${r.latencyDeltaPct >= 0 ? "+" : ""}${r.latencyDeltaPct}%, cost ${r.costDeltaPct >= 0 ? "+" : ""}${r.costDeltaPct}%, tokens ${r.tokenDeltaPct >= 0 ? "+" : ""}${r.tokenDeltaPct}%`,
      );
      for (const v of r.violations) {
        lines.push(`         - ${v.rule}: ${v.message}`);
      }
    }
  }

  return lines.join("\n");
}

export function formatJson(report: SuiteReport): string {
  return JSON.stringify(report, null, 2);
}

// A pipe ends a table cell, even inside backticks, and a newline ends the row.
function cell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function formatGithubMarkdown(report: SuiteReport): string {
  const statusIcon = report.failed === 0 ? "PASS" : "FAIL";
  const lines: string[] = [];
  lines.push(`## TraceGate \`${report.mode}\` — ${statusIcon}`);
  lines.push("");
  lines.push(`**Summary:** ${report.passed} passed / ${report.failed} failed (${report.total} total)`);
  lines.push("");

  if (report.checkResults && report.checkResults.length > 0) {
    lines.push("| Trace | Status | Details |");
    lines.push("| :--- | :---: | :--- |");
    for (const r of report.checkResults) {
      const details =
        r.violations.length === 0
          ? "All assertions passed"
          : r.violations.map((v) => `\`${v.rule}\`: ${cell(v.message)}`).join("<br>");
      lines.push(`| \`${cell(r.id)}\` | ${r.passed ? "PASS" : "FAIL"} | ${details} |`);
    }
  }

  if (report.diffResults && report.diffResults.length > 0) {
    lines.push("| Trace | Status | Latency | Cost | Tokens | Violations |");
    lines.push("| :--- | :---: | :---: | :---: | :---: | :--- |");
    for (const r of report.diffResults) {
      const vText =
        r.violations.length === 0
          ? "None"
          : r.violations.map((v) => `\`${v.rule}\`: ${cell(v.message)}`).join("<br>");
      lines.push(
        `| \`${cell(r.id)}\` | ${r.passed ? "PASS" : "FAIL"} | ${r.latencyDeltaPct >= 0 ? "+" : ""}${r.latencyDeltaPct}% | ${r.costDeltaPct >= 0 ? "+" : ""}${r.costDeltaPct}% | ${r.tokenDeltaPct >= 0 ? "+" : ""}${r.tokenDeltaPct}% | ${vText} |`,
      );
    }
  }

  return lines.join("\n");
}
