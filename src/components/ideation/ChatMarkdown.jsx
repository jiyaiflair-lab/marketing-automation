import { Fragment } from 'react'

function renderInline(text, keyPrefix) {
  // Supports **bold**, *italic*, `code`, and [label](https://...)
  const tokens = []
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*[^*\n]+\*)/g
  let lastIndex = 0
  let match

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index))
    }
    const raw = match[0]
    const k = `${keyPrefix}-${match.index}`
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={k} className="font-semibold text-slate-900 dark:text-white">
          {raw.slice(2, -2)}
        </strong>
      )
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={k}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {raw.slice(1, -1)}
        </code>
      )
    } else if (raw.startsWith('[')) {
      const m = raw.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
      if (m) {
        tokens.push(
          <a
            key={k}
            href={m[2]}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-500 dark:text-indigo-400"
          >
            {m[1]}
          </a>
        )
      } else {
        tokens.push(raw)
      }
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={k} className="italic">
          {raw.slice(1, -1)}
        </em>
      )
    } else {
      tokens.push(raw)
    }
    lastIndex = regex.lastIndex
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex))
  }
  return tokens
}

/**
 * Lightweight, XSS-safe markdown renderer for conversational chatbot replies.
 */
export function ChatMarkdown({ text }) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      )
      continue
    }

    // Numbered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      )
      continue
    }

    // Headings
    const headingMatch = line.match(/^#{1,3}\s+(.*)$/)
    if (headingMatch) {
      blocks.push(
        <p key={`h-${i}`} className="font-semibold text-slate-900 dark:text-white">
          {renderInline(headingMatch[1], `h-${i}`)}
        </p>
      )
      i += 1
      continue
    }

    // Regular paragraph (combine consecutive non-list lines)
    const paraLines = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^#{1,3}\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i])
      i += 1
    }
    blocks.push(
      <p key={`p-${i}`}>
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl, `p-${i}-${idx}`)}
          </Fragment>
        ))}
      </p>
    )
  }

  return <div className="space-y-2.5">{blocks}</div>
}
