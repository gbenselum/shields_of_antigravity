function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInline(escaped: string): string {
  // Inline code first (protect content inside backticks)
  const codeSpans: string[] = [];
  let out = escaped.replace(/`([^`]+)`/g, (_m, inner: string) => {
    const idx = codeSpans.push(`<code class="md-inline-code">${inner}</code>`) - 1;
    return `\u0000CODE${idx}\u0000`;
  });

  // Links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
    return `<a href="#" class="md-link" data-open-url="${url}">${label}</a>`;
  });

  // Bold & italic
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Restore inline code
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idxStr: string) => codeSpans[Number(idxStr)] || '');
  return out;
}

export function renderMarkdown(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code blocks
    const fence = line.match(/^```([\w-]*)\s*$/);
    if (fence) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeLang = fence[1] || '';
        codeBuf = [];
      } else {
        html.push(
          `<pre class="md-pre">${codeLang ? `<div class="md-lang">${escHtml(codeLang)}</div>` : ''}<code>${escHtml(codeBuf.join('\n'))}</code></pre>`,
        );
        inCode = false;
        codeLang = '';
        codeBuf = [];
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      closeList();
      html.push('<hr class="md-hr" />');
      continue;
    }

    // Markdown table (header | sep | rows)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      closeList();
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => formatInline(escHtml(c.trim())));
      const headers = splitRow(line);
      i++; // skip separator
      const rows: string[][] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().includes('|')) {
        i++;
        rows.push(splitRow(lines[i]));
      }
      html.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
      );
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      html.push(`<h${lvl} class="md-h md-h${lvl}">${formatInline(escHtml(hMatch[2]))}</h${lvl}>`);
      continue;
    }

    // Blockquote
    const bqMatch = line.match(/^>\s?(.*)$/);
    if (bqMatch) {
      closeList();
      html.push(`<blockquote class="md-quote">${formatInline(escHtml(bqMatch[1]))}</blockquote>`);
      continue;
    }

    // List / checklist
    const liMatch = line.match(/^\s*[-*+]\s+(.+)$/) || line.match(/^\s*\d+\.\s+(.+)$/);
    if (liMatch) {
      if (!inList) {
        html.push('<ul class="md-list">');
        inList = true;
      }
      let body = liMatch[1];
      const checkMatch = body.match(/^\[( |x|X)\]\s+(.+)$/);
      if (checkMatch) {
        const checked = checkMatch[1].toLowerCase() === 'x';
        html.push(
          `<li class="md-check ${checked ? 'done' : ''}"><span>${checked ? '☑' : '☐'}</span><span>${formatInline(escHtml(checkMatch[2]))}</span></li>`,
        );
      } else {
        html.push(`<li>${formatInline(escHtml(body))}</li>`);
      }
      continue;
    }

    closeList();
    html.push(`<p class="md-p">${formatInline(escHtml(line))}</p>`);
  }

  closeList();
  if (inCode && codeBuf.length > 0) {
    html.push(`<pre class="md-pre"><code>${escHtml(codeBuf.join('\n'))}</code></pre>`);
  }
  return html.join('\n');
}
