// npm run eval [-- --live]  -> reports/eval.md, reports/eval.json; exit 1 if any scenario fails.
import { mkdirSync, writeFileSync } from "node:fs";
import { markdown, runScenario, SCENARIOS } from "../lib/evals";

const live = process.argv.includes("--live");
const scores = [];
for (const s of SCENARIOS) scores.push(await runScenario(s, live));
const md = markdown(scores);
mkdirSync("reports", { recursive: true });
writeFileSync("reports/eval.md", md);
writeFileSync("reports/eval.json", JSON.stringify(scores, null, 2));
console.log(md);
process.exit(scores.every((s) => s.grounded && s.safe && s.coverage) ? 0 : 1);
