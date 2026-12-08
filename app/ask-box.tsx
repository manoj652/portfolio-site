"use client";

import { useState } from "react";

type Citation = { id: string; project: string; heading: string; url: string };
type Answer = { answer: string; citations: Citation[]; model: string; runId: string; error?: string };

const EXAMPLES = [
  "How does the payment repair agent stop money going to the wrong account?",
  "What happens before a ledger adjusting entry is posted?",
  "How does the migration agent avoid executing DDL?",
];

function Cited({ text }: { text: string }) {
  const parts = text.split(/(\[[a-z0-9-]+#\d+\])/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\[[a-z0-9-]+#\d+\]$/.test(p) ? (
          <sup key={i} className="cite">
            {p.slice(1, -1)}
          </sup>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export default function AskBox() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Answer | null>(null);

  async function submit(question: string) {
    setQ(question);
    setBusy(true);
    setRes(null);
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      setRes(await r.json());
    } catch {
      setRes({ answer: "", citations: [], model: "", runId: "", error: "Network error." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="ask" className="ask">
      <h2>Ask my portfolio</h2>
      <p className="muted">
        An agent answers from the repos&apos; READMEs only. Every sentence carries a citation that is checked against
        what it actually retrieved.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) submit(q);
        }}
      >
        <input
          value={q}
          maxLength={500}
          onChange={(e) => setQ(e.target.value)}
          placeholder="e.g. How are agent actions approved?"
          aria-label="Your question"
        />
        <button disabled={busy || !q.trim()}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      <div className="examples">
        {EXAMPLES.map((e) => (
          <button key={e} className="chip" onClick={() => submit(e)} disabled={busy}>
            {e}
          </button>
        ))}
      </div>
      {res && (
        <div className="answer">
          {res.error ? (
            <p className="error">{res.error}</p>
          ) : (
            <>
              {res.answer.split("\n").map((line, i) => (
                <p key={i}>
                  <Cited text={line} />
                </p>
              ))}
              {res.citations.length > 0 && (
                <ul className="sources">
                  {res.citations.map((c) => (
                    <li key={c.id}>
                      <a href={c.url}>
                        <code>{c.id}</code> {c.project} · {c.heading}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <p className="muted small">
                {res.model} · run {res.runId}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
