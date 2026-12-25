import { marked } from "marked";
import { type ComponentProps, memo, type ReactNode, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { system } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { CodeBlock } from "./CodeBlock";

/** Inside of the app, a link would replace the whole window. */
function Link({ href, children }: { href?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      title={href}
      onClick={(event) => {
        event.preventDefault();
        // An image can be inside of a link.
        event.stopPropagation();
        if (href && /^https?:/i.test(href)) system.openExternalUrl(href).catch(notifyError);
      }}
    >
      {children}
    </a>
  );
}

const PLUGINS = [remarkGfm, remarkBreaks];

const COMPONENTS: Components = {
  pre: ({ children }) => <>{children}</>,
  code: Code,
  a: ({ href, children }) => <Link href={href}>{children}</Link>,
  // To load an image can tell its server what the model has read, so that is up to the user.
  img: ({ src, alt }) => <Link href={typeof src === "string" ? src : undefined}>{alt || src}</Link>,
  table: ({ children }) => <table className="w-full table-fixed border-collapse my-2 text-[13px]">{children}</table>,
  th: ({ children }) => (
    <th className="border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-left font-semibold text-on-surface/90 break-words align-top">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-white/[0.06] px-2.5 py-1.5 text-on-surface/75 align-top break-words">{children}</td>
  ),
};

function Code({ className, children }: ComponentProps<"code">) {
  const text = String(children);
  const [, language] = /language-(\S+)/.exec(className ?? "") ?? [];
  // Only blocks end with a line break or name a language.
  if (!language && !text.includes("\n")) {
    return (
      <code className="bg-[#1A2230] text-[#E8EAF0] rounded-sm px-1.5 py-0.5 font-mono text-[12px] border border-white/[0.06]">
        {children}
      </code>
    );
  }
  return <CodeBlock code={text.replace(/\n$/, "")} language={language} />;
}

const Block = memo(({ text }: { text: string }) => (
  <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>
    {text}
  </ReactMarkdown>
));

/** Renders each block by itself, so that a growing answer only renders its last one again. */
export const Markdown = memo(({ text, className }: { text: string; className?: string }) => {
  const blocks = useMemo(() => marked.lexer(text).map((token) => token.raw), [text]);
  return (
    <div className={className}>
      {blocks.map((block, index) => (
        <Block key={index} text={block} />
      ))}
    </div>
  );
});
