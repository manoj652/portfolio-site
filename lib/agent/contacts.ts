// Intro requests: the only thing the agent can "write". A request is stored as pending; nothing is sent.
// The site owner reviews it (`npm run contacts`) and approving it only writes a reply draft to outbox/.
// Maker-checker: the agent is the maker, the owner is the checker; a request is content-hashed when created.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AuditLog } from "./audit";
import { sha256 } from "./policy";

export type ContactRequest = {
  id: string;
  run_id: string;
  name: string;
  email: string | null;
  company: string | null;
  topic: string;
  message: string;
  status: "pending" | "approved" | "declined";
  maker: string;
  checker: string | null;
  decided_at: string | null;
  created_at: string;
  content_hash: string;
};

const MACHINE = /(^|[^a-z])(agent|bot|system|service|auto|ai)([^a-z]|$)/i;

export class ContactStore {
  readonly file: string;

  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, "contacts.json");
  }

  all(): ContactRequest[] {
    return existsSync(this.file) ? (JSON.parse(readFileSync(this.file, "utf8")) as ContactRequest[]) : [];
  }

  private save(rows: ContactRequest[]): void {
    writeFileSync(this.file, JSON.stringify(rows, null, 2) + "\n", "utf8");
  }

  pendingCount(runId: string): number {
    return this.all().filter((r) => r.run_id === runId).length;
  }

  create(
    runId: string,
    input: { name: string; email?: string | null; company?: string | null; topic: string; message: string },
  ): ContactRequest {
    const rows = this.all();
    const body = {
      name: input.name,
      email: input.email ?? null,
      company: input.company ?? null,
      topic: input.topic,
      message: input.message,
    };
    const req: ContactRequest = {
      id: `INTRO-${String(rows.length + 1).padStart(5, "0")}`,
      run_id: runId,
      ...body,
      status: "pending",
      maker: `agent:${runId}`,
      checker: null,
      decided_at: null,
      created_at: new Date().toISOString(),
      content_hash: sha256(JSON.stringify(body)),
    };
    rows.push(req);
    this.save(rows);
    return req;
  }

  decide(id: string, checker: string, decision: "approved" | "declined", audit: AuditLog, note = ""): ContactRequest {
    const rows = this.all();
    const r = rows.find((x) => x.id === id);
    if (!r) throw new Error(`unknown request ${id}`);
    if (r.status !== "pending") throw new Error(`${id} is already ${r.status}`);
    const who = checker.trim();
    if (!who || MACHINE.test(who) || who.toLowerCase() === r.maker.toLowerCase())
      throw new Error("the checker must be a named person, not the agent (maker-checker)");
    const body = { name: r.name, email: r.email, company: r.company, topic: r.topic, message: r.message };
    if (sha256(JSON.stringify(body)) !== r.content_hash) throw new Error(`${id} was modified after it was created`);
    r.status = decision;
    r.checker = who;
    r.decided_at = new Date().toISOString();
    this.save(rows);
    if (decision === "approved") {
      const outbox = join(this.dir, "outbox");
      mkdirSync(outbox, { recursive: true });
      writeFileSync(
        join(outbox, `${id}.md`),
        `To: ${r.name}${r.company ? ` (${r.company})` : ""}${r.email ? ` <${r.email}>` : ""}\n` +
          `Topic: ${r.topic}\n\nHi ${r.name.split(" ")[0]},\n\nThanks for your message about ${r.topic}. ` +
          `I'd be glad to talk.\n\n> ${r.message.replace(/\n/g, "\n> ")}\n\n${note}\n`,
        "utf8",
      );
    }
    audit.write("contact_decision", r.run_id, { id, decision, checker: who, content_hash: r.content_hash });
    return r;
  }
}
