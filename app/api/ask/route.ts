// POST /api/ask {question} -> cited answer. Claude when ANTHROPIC_API_KEY is set (and ASK_MODE != offline),
// otherwise the deterministic offline model. Per-IP rate limit; nothing here can send a message or change data.

import { ask } from "@/lib/agent/agent";
import { ClaudeModel, OfflineModel } from "@/lib/agent/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.ASK_RATE_LIMIT ?? 10);
const hits = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > LIMIT;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip)) return Response.json({ error: "Too many questions; try again in a minute." }, { status: 429 });
  let body: { question?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Send JSON: {"question": "..."}' }, { status: 400 });
  }
  const live = Boolean(process.env.ANTHROPIC_API_KEY) && process.env.ASK_MODE !== "offline";
  const q = typeof body.question === "string" ? body.question : "";
  try {
    const res = await ask(body.question, live ? new ClaudeModel() : new OfflineModel(q));
    return Response.json({
      answer: res.answer,
      citations: res.citations,
      intro: res.intro,
      model: res.model,
      runId: res.runId,
    });
  } catch {
    return Response.json({ error: "The assistant is unavailable right now." }, { status: 503 });
  }
}
