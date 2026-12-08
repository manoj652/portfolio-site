// Refresh content/projects.json from GitHub (public repos only): description, topics, language, stars,
// last push and the README. The site and the agent read only this snapshot, so builds and CI are offline.
// Needs the GitHub CLI (`gh`) logged in, or GITHUB_TOKEN for higher rate limits.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync("portfolio.config.json", "utf8"));
const gh = (path) => JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 32 << 20 }));

const projects = [];
for (const p of cfg.projects) {
  const repo = gh(`repos/${cfg.owner}/${p.repo}`);
  if (repo.private) throw new Error(`${p.repo} is private: only public repos belong on the site`);
  const readme = gh(`repos/${cfg.owner}/${p.repo}/readme`);
  projects.push({
    slug: p.repo,
    name: p.repo,
    domain: p.domain,
    flagship: Boolean(p.flagship),
    description: repo.description ?? "",
    url: repo.html_url,
    language: repo.language,
    topics: repo.topics ?? [],
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at,
    readme: Buffer.from(readme.content, "base64").toString("utf8"),
  });
  console.log(`synced ${p.repo}`);
}
writeFileSync(
  "content/projects.json",
  JSON.stringify({ owner: cfg.owner, syncedAt: new Date().toISOString(), projects }, null, 2) + "\n",
);
