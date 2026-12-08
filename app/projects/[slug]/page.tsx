import { marked } from "marked";
import { notFound } from "next/navigation";
import { cleanMarkdown, project, projects } from "@/lib/corpus";

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = project(slug);
  if (!p) notFound();
  // READMEs are the owner's own public repos; raw HTML in them is dropped before rendering.
  const html = await marked.parse(cleanMarkdown(p.readme).replace(/<[^>]+>/g, ""));
  return (
    <article className="readme">
      <p className="muted small">
        <a href="/#projects">← all projects</a> · {p.domain} · {p.language} ·{" "}
        <a href={p.url}>github.com/{p.url.split("github.com/")[1]}</a>
      </p>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
