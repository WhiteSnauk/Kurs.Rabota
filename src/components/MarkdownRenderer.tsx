import React from 'react';

interface MarkdownRendererProps {
  markdown: string;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text
    .split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\wА-Яа-яЁё])_[^_\n]+_(?![\wА-Яа-яЁё])|\*[^*\n]+\*)/g)
    .filter(Boolean);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (
      ((part.startsWith('_') && part.endsWith('_')) ||
        (part.startsWith('*') && part.endsWith('*'))) &&
      part.length > 2
    ) {
      return (
        <em key={idx} className="italic text-slate-800">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-[12px] font-mono text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function isTableSeparatorRow(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = cleaned.split('|').map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ markdown }) => {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Explicit page break marker
    if (trimmed === '<!-- PAGE_BREAK -->') {
      blocks.push(
        <div
          key={`pb-${i}`}
          className="my-7 flex items-center gap-3 text-[11px] font-mono text-slate-400 select-none"
        >
          <span className="h-px flex-1 bg-slate-200" />
          <span>Новая страница А4</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>
      );
      i += 1;
      continue;
    }

    if (
      trimmed === '<!-- SPACER -->' ||
      trimmed === '<!-- SPACER_LG -->' ||
      trimmed === '<!-- SPACER_MD -->' ||
      trimmed === '<!-- SPACER_BOTTOM -->'
    ) {
      const cls =
        trimmed === '<!-- SPACER_LG -->'
          ? 'h-14'
          : trimmed === '<!-- SPACER_MD -->'
          ? 'h-10'
          : trimmed === '<!-- SPACER_BOTTOM -->'
          ? 'h-16'
          : 'h-6';
      blocks.push(<div key={`sp-${i}`} className={cls} />);
      i += 1;
      continue;
    }

    if (trimmed === '<!-- APPENDIX_COVER -->') {
      blocks.push(
        <div
          key={`appcov-${i}`}
          className="min-h-[420px] flex items-center justify-center text-center"
        >
          <p className="text-base font-bold tracking-wide text-slate-900 uppercase">ПРИЛОЖЕНИЯ</p>
        </div>
      );
      i += 1;
      continue;
    }

    if (trimmed === '<!-- TITLE_SIGNATURES -->') {
      i += 1;
      const sigLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '<!-- /TITLE_SIGNATURES -->') {
        if (lines[i].trim() !== '') {
          sigLines.push(lines[i].trim());
        }
        i += 1;
      }
      i += 1;
      blocks.push(
        <div
          key={`sig-${i}`}
          className="my-4 ml-auto w-full sm:w-[340px] space-y-1 text-sm text-slate-900"
        >
          {sigLines.map((sLine, idx) => {
            if (sLine === '<!-- SIG_LINE -->') {
              return <div key={idx} className="pt-5 border-b border-slate-900 w-full" />;
            }
            const isUrl = /^https?:\/\//i.test(sLine);
            const isHint = sLine === '(подпись)';
            return (
              <p
                key={idx}
                className={
                  isHint
                    ? 'text-center text-xs text-slate-700 w-full'
                    : isUrl
                    ? 'text-xs leading-snug break-all text-slate-800'
                    : 'leading-snug'
                }
              >
                {renderInline(sLine)}
              </p>
            );
          })}
        </div>
      );
      continue;
    }

    if (trimmed === '<!-- TOC_LIST -->') {
      i += 1;
      const tocRows: Array<{ kind: string; title: string; page: string }> = [];
      while (i < lines.length && lines[i].trim() !== '<!-- /TOC_LIST -->') {
        const tLine = lines[i].trim();
        if (tLine) {
          const parts = tLine.split('|');
          if (parts.length >= 3) {
            tocRows.push({
              kind: parts[0],
              title: parts[1],
              page: parts[2],
            });
          }
        }
        i += 1;
      }
      i += 1;
      blocks.push(
        <div key={`toc-${i}`} className="my-4 space-y-1.5 text-sm text-slate-900">
          {tocRows.map((entry, idx) => {
            const padCls =
              entry.kind === 'TOC_SUB2'
                ? 'pl-10'
                : entry.kind === 'TOC_SUB'
                ? 'pl-5'
                : '';
            const boldCls = entry.kind === 'TOC_SECTION_BOLD' ? 'font-semibold' : '';
            return (
              <div key={idx} className={`flex items-baseline gap-2 ${padCls} ${boldCls}`}>
                <span className="shrink-0 max-w-[82%]">{entry.title}</span>
                <span className="flex-1 border-b border-dotted border-slate-400" />
                <span className="shrink-0 font-mono tabular-nums text-xs text-slate-700">
                  {entry.page}
                </span>
              </div>
            );
          })}
        </div>
      );
      continue;
    }

    // Centered single-line block marker
    if (trimmed === '<!-- CENTER -->') {
      i += 1;
      if (i < lines.length && lines[i].trim() !== '') {
        blocks.push(
          <p
            key={`center-${i}`}
            className="my-1.5 text-sm text-slate-900 text-center leading-relaxed"
          >
            {renderInline(lines[i].trim())}
          </p>
        );
        i += 1;
      }
      continue;
    }

    // Code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <div key={`code-${i}`} className="my-4 rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
          {lang && (
            <div className="px-4 py-1.5 bg-slate-950 border-b border-slate-800 text-[11px] font-mono text-slate-400">
              {lang}
            </div>
          )}
          <pre className="p-4 overflow-x-auto text-xs font-mono leading-relaxed text-slate-100">
            {codeLines.join('\n')}
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-6 border-slate-200" />);
      i += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      const h1Text = trimmed.slice(2);
      const isAppendix = /^Приложение\s+[А-Я]/i.test(h1Text);
      blocks.push(
        <h1
          key={`h1-${i}`}
          className={`text-xl sm:text-2xl font-bold text-slate-900 mt-2 mb-4 ${
            isAppendix ? 'text-center' : ''
          }`}
        >
          {renderInline(h1Text)}
        </h1>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      const h2Text = trimmed.slice(3);
      const isCenteredGost = /^(СОДЕРЖАНИЕ|ВВЕДЕНИЕ|ЗАКЛЮЧЕНИЕ|СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ|РАЗДЕЛ\s+\d+)/i.test(
        h2Text
      );
      blocks.push(
        <h2
          key={`h2-${i}`}
          className={`text-base sm:text-lg font-semibold text-slate-900 mt-7 mb-3 pb-2 border-b border-slate-200 ${
            isCenteredGost ? 'text-center' : ''
          }`}
        >
          {renderInline(h2Text)}
        </h2>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h3 key={`h3-${i}`} className="text-sm sm:text-base font-semibold text-slate-900 mt-5 mb-2">
          {renderInline(trimmed.slice(4))}
        </h3>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('#### ')) {
      blocks.push(
        <h4 key={`h4-${i}`} className="text-sm font-semibold italic text-slate-800 mt-4 mb-1.5 text-center">
          {renderInline(trimmed.slice(5))}
        </h4>
      );
      i += 1;
      continue;
    }

    // Table caption
    if (/^Таблица\s+[\dА-Я]+\.[\d]+\s+—/i.test(trimmed)) {
      blocks.push(
        <p key={`tblcap-${i}`} className="mt-5 mb-1.5 text-sm font-medium text-slate-900">
          {renderInline(trimmed)}
        </p>
      );
      i += 1;
      continue;
    }

    // Markdown Table
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1])) {
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-700">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="py-2.5 px-3 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="py-2.5 px-3 text-slate-700 align-top">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (trimmed.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        items.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 space-y-1.5 list-disc pl-5 text-sm text-slate-700">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 space-y-1.5 list-decimal pl-5 text-sm text-slate-700">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (preserve Markdown hard line breaks ending with two spaces)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('- ') &&
      !/^\d+\.\s/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('|') &&
      !/^---+$/.test(lines[i].trim()) &&
      !/^Таблица\s+[\dА-Я]+\.[\d]+\s+—/i.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('<!--')
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-2.5 text-sm text-slate-700 leading-relaxed">
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {renderInline(pLine.trim())}
            {pIdx < paraLines.length - 1 &&
              (pLine.endsWith('  ') ? <br /> : ' ')}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="max-w-none">{blocks}</div>;
};
