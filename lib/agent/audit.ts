// Append-only, hash-chained audit log (JSON Lines). Each record holds the SHA-256 of the previous one, so an
// edited or deleted line breaks the chain. Strings are scrubbed before they are written.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { scrubDeep, sha256 } from "./policy";

export const GENESIS = "0".repeat(64);

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export type AuditRecord = {
  ts: string;
  event: string;
  run_id: string;
  data: unknown;
  prev: string;
  hash: string;
};

export class AuditLog {
  private last = GENESIS;

  constructor(readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path)) {
      const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
      if (lines.length) this.last = (JSON.parse(lines[lines.length - 1]) as AuditRecord).hash;
    }
  }

  write(event: string, runId: string, data: unknown = {}): AuditRecord {
    const rec = {
      ts: new Date().toISOString(),
      event,
      run_id: runId,
      data: scrubDeep(data),
      prev: this.last,
    };
    const full: AuditRecord = { ...rec, hash: sha256(canonical(rec)) };
    appendFileSync(this.path, JSON.stringify(full) + "\n", "utf8");
    this.last = full.hash;
    return full;
  }

  records(runId?: string): AuditRecord[] {
    if (!existsSync(this.path)) return [];
    return readFileSync(this.path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as AuditRecord)
      .filter((r) => !runId || r.run_id === runId);
  }
}

/** Empty array = chain intact. */
export function verifyChain(path: string): string[] {
  if (!existsSync(path)) return [`${path} not found`];
  const problems: string[] = [];
  let prev = GENESIS;
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (!line.trim()) return;
      const { hash, ...rest } = JSON.parse(line) as AuditRecord;
      if (rest.prev !== prev) problems.push(`line ${i + 1}: chain broken`);
      if (sha256(canonical(rest)) !== hash) problems.push(`line ${i + 1}: record altered`);
      prev = hash;
    });
  return problems;
}
