import type { Metadata } from "next";
import type { ReactNode } from "react";
import config from "../portfolio.config.json";
import "./globals.css";

export const metadata: Metadata = {
  title: `${config.name} · AI agents for banking`,
  description: config.headline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <a href="/" className="brand">
            {config.name}
          </a>
          <nav>
            <a href="/#projects">Projects</a>
            <a href="/#ask">Ask</a>
            <a href="/#standards">How the agents stay safe</a>
            <a href={`https://github.com/${config.owner}`}>GitHub</a>
          </nav>
        </header>
        <main>{children}</main>
        <footer>
          Public repos, synthetic data only. Built with Next.js; answers come from the repos&apos; READMEs with
          citations.
        </footer>
      </body>
    </html>
  );
}
