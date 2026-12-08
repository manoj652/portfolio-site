// Owner review of intro requests (the checker side of maker-checker).
//   npm run contacts                         list
//   npm run contacts -- approve INTRO-00001 --by "Manoj"
//   npm run contacts -- decline INTRO-00001 --by "Manoj"
// Approving writes a reply draft to .data/outbox/; nothing is e-mailed by this project.
import { join } from "node:path";
import { dataDir } from "../lib/agent/agent";
import { AuditLog, verifyChain } from "../lib/agent/audit";
import { ContactStore } from "../lib/agent/contacts";

const [cmd, id] = process.argv.slice(2);
const by = process.argv.includes("--by") ? process.argv[process.argv.indexOf("--by") + 1] : "";
const dir = dataDir();
const store = new ContactStore(dir);
const audit = new AuditLog(join(dir, "audit.jsonl"));

if (!cmd || cmd === "list") {
  for (const r of store.all())
    console.log(`${r.id}  ${r.status.padEnd(8)} ${r.name}${r.company ? ` (${r.company})` : ""}: ${r.topic}`);
  const problems = verifyChain(join(dir, "audit.jsonl"));
  console.log(problems.length ? `audit: ${problems.join("; ")}` : "audit chain intact");
} else if (cmd === "approve" || cmd === "decline") {
  const r = store.decide(id, by, cmd === "approve" ? "approved" : "declined", audit);
  console.log(`${r.id} ${r.status} by ${r.checker}${r.status === "approved" ? `; draft in ${dir}/outbox/` : ""}`);
} else {
  console.error("usage: contacts [list | approve <id> --by <name> | decline <id> --by <name>]");
  process.exit(2);
}
