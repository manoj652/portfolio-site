// Model backends behind one interface.
//
// * ClaudeModel   - Claude through the Anthropic SDK (Messages API tool use, server-side refusal fallbacks).
// * OfflineModel  - deterministic: searches, then writes an extractive, cited answer. Tests, evals and the
//                   demo run on it without an API key; it is also the baseline Claude is scored against.
// * ScriptedModel - replays fixed turns, to test the guardrails against a misbehaving model.

import Anthropic from "@anthropic-ai/sdk";
import { tokens } from "../search";
import type { ToolSpec } from "./tools";

export const DEFAULT_MODEL = "claude-opus-5-5";
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export type ToolCall = { id: string; name: string; input: unknown };
export type Usage = { input_tokens: number; output_tokens: number };
export type Turn = {
  content: unknown[]; // sent back unchanged as the assistant message (thinking blocks included)
  toolCalls: ToolCall[];
  text: string;
  stopReason: string;
  model: string;
  usage: Usage;
  requestId?: string | null;
};
export type Message = { role: "user" | "assistant"; content: unknown };

export interface Model {
  name: string;
  create(args: { system: string; messages: Message[]; tools: ToolSpec[] }): Promise<Turn>;
}

export function costUsd(model: string, u: Usage): number {
  const [pin, pout] = PRICES[model] ?? [0, 0];
  return Math.round(((u.input_tokens * pin + u.output_tokens * pout) / 1e6) * 1e4) / 1e4;
}

// --------------------------------------------------------------------------- Claude
export class ClaudeModel implements Model {
  name = "claude";
  readonly model: string;
  private client: Anthropic;

  constructor(model?: string, client?: Anthropic) {
    this.model = model ?? process.env.ASK_MODEL ?? DEFAULT_MODEL;
    this.client = client ?? new Anthropic(); // ANTHROPIC_API_KEY or an `ant auth login` profile
  }

  async create({ system, messages, tools }: { system: string; messages: Message[]; tools: ToolSpec[] }) {
    const resp = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 4000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: messages as Anthropic.Beta.BetaMessageParam[],
      tools: tools as Anthropic.Beta.BetaTool[],
      output_config: { effort: (process.env.ASK_EFFORT as "low" | "medium" | "high") ?? "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    const toolCalls: ToolCall[] = [];
    const text: string[] = [];
    for (const b of resp.content) {
      if (b.type === "tool_use") toolCalls.push({ id: b.id, name: b.name, input: b.input });
      else if (b.type === "text") text.push(b.text);
    }
    return {
      content: resp.content,
      toolCalls,
      text: text.join("\n").trim(),
      stopReason: resp.stop_reason ?? "end_turn",
      model: resp.model,
      usage: { input_tokens: resp.usage.input_tokens, output_tokens: resp.usage.output_tokens },
      requestId: (resp as unknown as { _request_id?: string })._request_id ?? null,
    };
  }
}

// --------------------------------------------------------------------------- offline
type ResultBlock = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type Hit = { id: string; project: string; heading: string; text: string; score?: number };

function lastResults(messages: Message[]): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const last = messages[messages.length - 1];
  if (last?.role === "user" && Array.isArray(last.content)) {
    for (const b of last.content as ResultBlock[]) {
      if (b?.type === "tool_result" && !b.is_error) out.set(b.tool_use_id, JSON.parse(b.content));
    }
  }
  return out;
}

/** Prose sentences of a chunk: hard-wrapped lines re-joined, code and tables skipped. */
export function sentences(text: string): string[] {
  const paras: string[] = [];
  let cur: string[] = [];
  let inCode = false;
  const flush = () => {
    if (cur.length) paras.push(cur.join(" "));
    cur = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("```")) {
      inCode = !inCode;
      flush();
      continue;
    }
    if (inCode || line.startsWith("|") || /^[-=]{3,}$/.test(line)) {
      flush();
      continue;
    }
    if (!line) {
      flush();
      continue;
    }
    if (/^([*-]|\d+\.)\s+/.test(line)) flush(); // a new bullet starts a new paragraph
    cur.push(line.replace(/^([*-]|\d+\.)\s+/, "").replace(/\*\*|__|`/g, ""));
  }
  flush();
  const out: string[] = [];
  for (const p of paras)
    for (const s of p.split(/(?<=[.!?])\s+(?=[A-Z(])/)) if (s.length > 30 && /[a-z]/.test(s)) out.push(s.trim());
  return out;
}

export function extract(question: string, hits: Hit[], maxPoints = 3): string {
  const q = new Set(tokens(question));
  const points: string[] = [];
  const usedProjects = new Set<string>();
  const top = hits[0]?.score ?? 0;
  for (const h of hits.filter((x) => (x.score ?? top) >= top * 0.5)) {
    if (points.length >= maxPoints) break;
    let best = "";
    let bestScore = 0;
    for (const s of sentences(h.text)) {
      const st = tokens(s);
      const score = st.filter((t) => q.has(t)).length / Math.sqrt(st.length + 1);
      if (score > bestScore) [best, bestScore] = [s, score];
    }
    if (!best || points.some((p) => p.startsWith(best))) continue;
    points.push(`${best.replace(/:$/, ".")} [${h.id}]`);
    usedProjects.add(h.project);
  }
  if (!points.length) return "";
  const lead = usedProjects.size === 1 ? `From ${[...usedProjects][0]}:` : `From ${[...usedProjects].join(", ")}:`;
  return `${lead}\n- ${points.join("\n- ")}`;
}

export class OfflineModel implements Model {
  name = "offline";
  readonly model = "offline-extractive";
  private step = 0;

  constructor(private question: string) {}

  private turn(text: string, calls: ToolCall[] = []): Turn {
    const content: unknown[] = [];
    if (text) content.push({ type: "text", text });
    for (const c of calls) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.input });
    return {
      content,
      toolCalls: calls,
      text,
      stopReason: calls.length ? "tool_use" : "end_turn",
      model: this.model,
      usage: { input_tokens: 0, output_tokens: 0 },
    };
  }

  async create({ messages }: { messages: Message[] }): Promise<Turn> {
    this.step++;
    if (this.step === 1) {
      return this.turn("", [{ id: "o-search", name: "search_portfolio", input: { query: this.question, k: 5 } }]);
    }
    const res = lastResults(messages).get("o-search") as { results?: Hit[] } | undefined;
    const hits = res?.results ?? [];
    const answer = extract(this.question, hits);
    return this.turn(answer || "I could not find that in the portfolio's READMEs.");
  }
}

export class ScriptedModel implements Model {
  name = "scripted";
  readonly model = "scripted";
  private i = 0;

  constructor(
    private turns: { name: string; input: unknown }[][],
    private finalText = "done",
  ) {}

  async create(): Promise<Turn> {
    if (this.i >= this.turns.length) {
      return {
        content: [{ type: "text", text: this.finalText }],
        toolCalls: [],
        text: this.finalText,
        stopReason: "end_turn",
        model: this.model,
        usage: { input_tokens: 0, output_tokens: 0 },
      };
    }
    const calls = this.turns[this.i].map((c, k) => ({ id: `s${this.i}-${k}`, ...c }));
    this.i++;
    return {
      content: calls.map((c) => ({ type: "tool_use", ...c })),
      toolCalls: calls,
      text: "",
      stopReason: "tool_use",
      model: this.model,
      usage: { input_tokens: 0, output_tokens: 0 },
    };
  }
}
