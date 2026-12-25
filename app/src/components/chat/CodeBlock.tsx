import { useEffect, useState } from "react";
import { bundledLanguages, codeToHtml } from "shiki";

const THEME = "github-dark";

/** Code with syntax highlighting, if there is one for the language. */
export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [highlighted, setHighlighted] = useState<{ code: string; html: string } | null>(null);

  useEffect(() => {
    const lang = language?.toLowerCase();
    if (!lang || !(lang in bundledLanguages)) return;
    let cancelled = false;
    codeToHtml(code, { lang, theme: THEME })
      .then((html) => {
        if (!cancelled) setHighlighted({ code, html });
      })
      .catch((error) => console.warn(`Failed to highlight ${lang}:`, error));
    return () => {
      cancelled = true;
    };
  }, [code, language]);

  const className =
    "not-prose my-2 w-full rounded-sm border border-white/[0.06] bg-[#0D1117] text-on-surface text-[13px] leading-relaxed overflow-x-auto [&>pre]:m-0 [&>pre]:w-max [&>pre]:min-w-full [&>pre]:px-4 [&>pre]:py-3";
  // The highlighter escapes the code.
  return highlighted?.code === code ? (
    <div className={className} dangerouslySetInnerHTML={{ __html: highlighted.html }} />
  ) : (
    <div className={className}>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
