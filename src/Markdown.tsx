import { Fragment, type ReactNode } from "react";

/** A deliberately small Markdown renderer for profile bios: headings, paragraphs,
 * bullet lists, bold, italic, inline code and https links. It builds React
 * elements, never HTML, so nothing from a Geo profile can execute here. */
const safeHref = (raw: string) => {
  try {
    const url = new URL(raw.trim());
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};
function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern =
    /(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(_([^_]+)_)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0,
    m: RegExpExecArray | null,
    i = key;
  while ((m = pattern.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[2]) out.push(<strong key={i++}>{m[2]}</strong>);
    else if (m[4] || m[6]) out.push(<em key={i++}>{m[4] ?? m[6]}</em>);
    else if (m[8]) out.push(<code key={i++}>{m[8]}</code>);
    else if (m[10]) {
      const href = safeHref(m[11]);
      out.push(
        href ? (
          <a key={i++} href={href} target="_blank" rel="noopener noreferrer">
            {m[10]}
          </a>
        ) : (
          m[10]
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export default function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  return (
    <div className="markdown">
      {blocks.map((block, b) => {
        const lines = block.split("\n").filter((l) => l.trim());
        if (!lines.length) return null;
        const heading = /^(#{1,3})\s+(.*)$/.exec(lines[0]);
        if (heading && lines.length === 1) {
          const level = heading[1].length;
          const Tag = level === 1 ? "h3" : level === 2 ? "h4" : "h5";
          return <Tag key={b}>{inline(heading[2])}</Tag>;
        }
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l)))
          return (
            <ul key={b}>
              {lines.map((l, i) => (
                <li key={i}>{inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        return (
          <p key={b}>
            {lines.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
