// BM25 retrieval over README chunks. Deterministic, dependency-free, fast enough for a few hundred chunks.

import type { Chunk } from "./corpus";

const STOP = new Set(
  "a an and are as at be by can does do for from has have how i in is it its me my of on or that the this to was what when where which who why will with you your about into than then there they".split(
    " ",
  ),
);

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9.+_-]*/g) ?? [])
    .map((t) => t.replace(/[._-]+$/, ""))
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

function stem(t: string): string {
  if (t.length > 5 && t.endsWith("ies")) return t.slice(0, -3) + "y";
  if (t.length > 4 && t.endsWith("ing")) return t.slice(0, -3);
  if (t.length > 4 && t.endsWith("ed")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

export type Hit = { chunk: Chunk; score: number };

export class Index {
  private docs: { chunk: Chunk; tf: Map<string, number>; len: number }[];
  private df = new Map<string, number>();
  private avg: number;

  constructor(chunks: Chunk[]) {
    this.docs = chunks.map((chunk) => {
      // The project name and heading are part of what a chunk is about.
      const toks = tokens(`${chunk.slug.replace(/-/g, " ")} ${chunk.heading} ${chunk.heading} ${chunk.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { chunk, tf, len: toks.length };
    });
    this.avg = this.docs.reduce((s, d) => s + d.len, 0) / Math.max(this.docs.length, 1);
  }

  search(query: string, k = 5, slug?: string, k1 = 1.4, b = 0.75): Hit[] {
    const q = [...new Set(tokens(query))];
    const n = this.docs.length;
    const hits: Hit[] = [];
    for (const d of this.docs) {
      if (slug && d.chunk.slug !== slug) continue;
      let score = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * d.len) / this.avg));
      }
      if (score > 0) hits.push({ chunk: d.chunk, score: Math.round(score * 1000) / 1000 });
    }
    return hits.sort((a, b2) => b2.score - a.score || a.chunk.id.localeCompare(b2.chunk.id)).slice(0, k);
  }
}
