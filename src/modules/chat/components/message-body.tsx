import { Fragment } from "react";

const TOKEN = /(https?:\/\/[^\s<]+|@[\p{L}\p{N}._-]+|BUG-\d+|T-\d+|`[^`\n]+`)/gu;

/** Plain text with links, @mentions, BUG-/T- references and `code` picked out. No HTML is ever injected. */
export function MessageBody({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(TOKEN).map((part, j) => {
            if (!part) return null;
            if (/^https?:\/\//.test(part))
              return (
                <a key={j} href={part} target="_blank" rel="noreferrer noopener" className="break-all font-medium text-accent underline">
                  {part}
                </a>
              );
            if (part.startsWith("@"))
              return (
                <span key={j} className={`rounded px-0.5 font-semibold ${/^@(here|channel|everyone)$/i.test(part) ? "bg-critical text-on-critical" : "bg-marigold/40 text-on-marigold"}`}>
                  {part}
                </span>
              );
            if (/^BUG-\d+$/.test(part))
              return (
                <a key={j} href={`/bugs?q=${part}`} className="rounded bg-tint px-1 font-mono text-[0.9em] font-semibold hover:underline">
                  {part}
                </a>
              );
            if (/^T-\d+$/.test(part)) return <span key={j} className="rounded bg-tint px-1 font-mono text-[0.9em] font-semibold">{part}</span>;
            if (part.startsWith("`")) return <code key={j} className="rounded bg-ground px-1 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
            return <Fragment key={j}>{part}</Fragment>;
          })}
        </Fragment>
      ))}
    </>
  );
}
