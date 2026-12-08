// The corpus: every public project's README, split into citable chunks by heading.
// Chunk ids look like `payment-repair-agent#4`; the agent may only cite ids it retrieved.

import data from "../content/projects.json";

export type Project = {
  slug: string;
  name: string;
  domain: string;
  flagship: boolean;
  description: string;
  url: string;
  language: string | null;
  topics: string[];
  stars: number;
  pushedAt: string;
  readme: string;
};

export type Chunk = {
  id: string;
  slug: string;
  heading: string;
  text: string;
  url: string;
};

export const projects: Project[] = (data as { projects: Project[] }).projects;
export const owner: string = (data as { owner: string }).owner;

export function project(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}

/** Markdown with badges, images and HTML comments removed; code kept (commands are useful answers). */
export function cleanMarkdown(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "") // linked badges
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links -> text
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkProject(p: Project, maxChars = 1400): Chunk[] {
  const out: Chunk[] = [];
  let heading = p.name;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    buf = [];
    if (!text) return;
    // Split long sections on paragraph boundaries, never mid-word.
    let part = "";
    const push = () => {
      if (part.trim())
        out.push({
          id: `${p.slug}#${out.length + 1}`,
          slug: p.slug,
          heading,
          text: part.trim(),
          url: `${p.url}#readme`,
        });
      part = "";
    };
    for (const para of text.split(/\n\s*\n/)) {
      if (part && part.length + para.length > maxChars) push();
      part += (part ? "\n\n" : "") + para;
    }
    push();
  };
  // The repo description is chunk 1, so every project has a short, accurate summary to cite.
  out.push({ id: `${p.slug}#1`, slug: p.slug, heading: "Summary", text: p.description, url: p.url });
  for (const line of cleanMarkdown(p.readme).split("\n")) {
    const m = /^#{1,3}\s+(.*)$/.exec(line);
    if (m) {
      flush();
      heading = m[1].replace(/[`*]/g, "").trim();
    } else {
      buf.push(line);
    }
  }
  flush();
  return out;
}

let cache: Chunk[] | null = null;
export function allChunks(): Chunk[] {
  cache ??= projects.flatMap((p) => chunkProject(p));
  return cache;
}
