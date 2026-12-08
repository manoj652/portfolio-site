// Ask from the command line: npm run ask -- "How does the payment repair agent stop wrong IBANs?" [--live]
import { ask } from "../lib/agent/agent";
import { ClaudeModel, OfflineModel } from "../lib/agent/model";

const args = process.argv.slice(2);
const live = args.includes("--live");
const question = args.filter((a) => a !== "--live").join(" ");
const res = await ask(question, live ? new ClaudeModel() : new OfflineModel(question));
console.log(res.answer + "\n");
for (const c of res.citations) console.log(`  [${c.id}] ${c.project} · ${c.heading}`);
console.log(`\n${res.runId} · ${res.model} · ${res.turns} turn(s) · $${res.costUsd.toFixed(4)}`);
