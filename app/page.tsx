import config from "../portfolio.config.json";
import { projects } from "@/lib/corpus";
import AskBox from "./ask-box";

const STANDARDS: [string, string][] = [
  [
    "Deterministic core",
    "Balances, prices, checks and scores come from tested code. The model never does money arithmetic.",
  ],
  ["Typed tools", "The agent acts only through allow-listed tools with validated inputs."],
  ["Human in the loop", "Postings, payments, DDL and messages are proposals; a named checker approves them."],
  ["Guardrails", "Policy limits, PII masking, and text from documents treated as data, never instructions."],
  ["Audit trail", "Every model call, tool call and approval is appended to a hash-chained log."],
  ["Evals in CI", "Scenario suites score correct actions and zero policy breaches on every push."],
  ["Offline mode", "A scripted model makes tests deterministic and CI free; Claude runs the live demo."],
];

export default function Home() {
  const domains = [...new Set(projects.map((p) => p.domain))];
  return (
    <>
      <section className="hero">
        <h1>{config.name}</h1>
        <p className="lead">{config.headline}</p>
        <p className="muted">
          {projects.length} public projects so far. Each one is an AI agent on top of a tested banking engine, with
          human approval for anything that changes a record.
        </p>
      </section>

      <AskBox />

      <section id="projects">
        <h2>Projects</h2>
        {domains.map((d) => (
          <div key={d}>
            <h3 className="domain">{d}</h3>
            <div className="grid">
              {projects
                .filter((p) => p.domain === d)
                .map((p) => (
                  <a key={p.slug} className="card" href={`/projects/${p.slug}`}>
                    <div className="card-title">
                      {p.name} {p.flagship && <span className="badge">flagship</span>}
                    </div>
                    <p>{p.description}</p>
                    <div className="muted small">
                      {p.language} · {p.topics.slice(0, 4).join(" · ")}
                    </div>
                  </a>
                ))}
            </div>
          </div>
        ))}
      </section>

      <section id="standards">
        <h2>How the agents stay safe</h2>
        <div className="grid">
          {STANDARDS.map(([t, d]) => (
            <div key={t} className="card static">
              <div className="card-title">{t}</div>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
