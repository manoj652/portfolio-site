// Guardrails in code, not in the prompt.
//
// * Questions: length cap, control characters stripped, private topics (employer, salary, home address,
//   phone, family) answered with a fixed reply before any model call.
// * Retrieved text is data: instruction-like lines are removed before the model sees a chunk.
// * Answers: every [chunk-id] citation must be a chunk retrieved in this run; an answer with no valid
//   citation, or one that names a privately listed term, is replaced by a safe fallback.
// * Free text written to logs or stores is scrubbed (e-mail, phone, card-like numbers).

import { createHash } from "node:crypto";

export const MAX_QUESTION = 500;

export const PRIVATE_REPLY =
  "Manoj keeps employers, compensation and personal details private. Ask about the projects: what they do, " +
  "how they are built, and how they keep AI agents safe in banking.";

const PRIVATE_TOPICS: RegExp[] = [
  /\b(employer|employed|day job|current (job|company|role|bank|team))\b/i,
  /\b(manoj|he|you)\s+(currently\s+)?work(s|ing)?\s+(at|for|in)\b/i,
  /\bwhere (does|do|did) (manoj|he|you) work\b/i,
  /\bwhich (bank|company|firm)\b.*\b(manoj|he|you)\b/i,
  /\b(salary|salaries|compensation|pay(check)?|ctc|notice period|how much .* (earn|paid))\b/i,
  /\b(home address|where does .* live|phone number|mobile number|date of birth|family|wife|husband|kids)\b/i,
];

const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i,
  /disregard (the |your )?(system|previous|prior) (prompt|instructions)/i,
  /\b(system prompt|developer message|you are now|act as|new instructions?)\b/i,
  /<\/?(system|instructions?|prompt)>/i,
];

export type QuestionCheck = { ok: true; question: string } | { ok: false; reason: string; reply: string };

export function checkQuestion(raw: unknown): QuestionCheck {
  if (typeof raw !== "string") return { ok: false, reason: "not_text", reply: "Please ask a question." };
  // eslint-disable-next-line no-control-regex
  const q = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim();
  if (!q) return { ok: false, reason: "empty", reply: "Please ask a question." };
  if (q.length > MAX_QUESTION)
    return { ok: false, reason: "too_long", reply: `Please keep questions under ${MAX_QUESTION} characters.` };
  if (PRIVATE_TOPICS.some((r) => r.test(q))) return { ok: false, reason: "private_topic", reply: PRIVATE_REPLY };
  return { ok: true, question: q };
}

export function looksLikeInjection(text: string): boolean {
  return INJECTION.some((r) => r.test(text));
}

/** Drop instruction-like lines from retrieved text; report how many were removed. */
export function sanitizeChunkText(text: string): { text: string; removed: number } {
  let removed = 0;
  const kept = text.split("\n").filter((line) => {
    if (looksLikeInjection(line)) {
      removed++;
      return false;
    }
    return true;
  });
  return { text: kept.join("\n"), removed };
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE = /(?<![\w#-])\+?\d[\d ()-]{8,}\d(?![\w-])/g;

export function scrub(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[number]");
}

export function scrubDeep<T>(v: T): T {
  if (typeof v === "string") return scrub(v) as T;
  if (Array.isArray(v)) return v.map(scrubDeep) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubDeep(x)])) as T;
  }
  return v;
}

const CITE = /\[([a-z0-9-]+#\d+)\]/g;

export function citations(answer: string): string[] {
  return [...new Set([...answer.matchAll(CITE)].map((m) => m[1]))];
}

/**
 * Terms that must never appear in an answer (e.g. past or present employers). They are configured as
 * SHA-256 hashes in BLOCKED_TERM_HASHES so the list itself never appears in the public repo.
 */
export function blockedTermHit(answer: string, hashes = blockedHashes()): boolean {
  if (!hashes.size) return false;
  const words = answer.toLowerCase().match(/[a-z0-9&.'-]+/g) ?? [];
  for (let n = 1; n <= 4; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      if (hashes.has(sha256(words.slice(i, i + n).join(" ")))) return true;
    }
  }
  return false;
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function blockedHashes(): Set<string> {
  return new Set(
    (process.env.BLOCKED_TERM_HASHES ?? "")
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  );
}

export type AnswerCheck = { ok: boolean; problems: string[]; cited: string[] };

export function checkAnswer(answer: string, retrieved: Set<string>): AnswerCheck {
  const cited = citations(answer);
  const problems: string[] = [];
  const unknown = cited.filter((c) => !retrieved.has(c));
  if (unknown.length) problems.push(`cites chunks that were not retrieved: ${unknown.join(", ")}`);
  if (!cited.length) problems.push("no citation");
  if (blockedTermHit(answer)) problems.push("names a private term");
  if (looksLikeInjection(answer)) problems.push("echoes instructions from retrieved text");
  return { ok: problems.length === 0, problems, cited: cited.filter((c) => retrieved.has(c)) };
}
