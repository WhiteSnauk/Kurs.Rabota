import {
  AlignmentType,
  Bookmark,
  BorderStyle,
  BuilderElement,
  Document,
  HeadingLevel,
  LeaderType,
  Packer,
  PageBreak,
  Paragraph,
  Run,
  SectionType,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignSection,
  WidthType,
  XmlComponent,
} from 'docx';
import PptxGenJS from 'pptxgenjs';
import {
  computeGostColumnWidths,
  DefenseContext,
  generatePresentationSlides,
  GOST_PAGE,
} from './documentGenerators';

export interface DocxExportOptions {
  academicGost?: boolean;
}

interface InlineRunStyle {
  font: string;
  size: number;
  color: string;
  codeSize: number;
}

function parseInlineRuns(
  text: string,
  baseSizeHalfPt = 24,
  options?: { pureBlack?: boolean; defaultBold?: boolean; defaultItalic?: boolean }
): TextRun[] {
  const pureBlack = options?.pureBlack ?? false;
  const style: InlineRunStyle = {
    font: 'Times New Roman',
    size: baseSizeHalfPt,
    color: pureBlack ? '000000' : '1E293B',
    codeSize: pureBlack ? Math.max(20, baseSizeHalfPt - 4) : Math.max(18, baseSizeHalfPt - 4),
  };

  const tokens = text
    .split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\wА-Яа-яЁё])_[^_\n]+_(?![\wА-Яа-яЁё])|\*[^*\n]+\*)/g)
    .filter(Boolean);

  return tokens.map((part) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return new TextRun({
        text: part.slice(2, -2),
        bold: true,
        italics: options?.defaultItalic,
        font: style.font,
        size: style.size,
        color: pureBlack ? '000000' : '0F172A',
      });
    }
    if (
      ((part.startsWith('_') && part.endsWith('_')) ||
        (part.startsWith('*') && part.endsWith('*'))) &&
      part.length > 2
    ) {
      return new TextRun({
        text: part.slice(1, -1),
        bold: options?.defaultBold,
        italics: true,
        font: style.font,
        size: style.size,
        color: style.color,
      });
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return new TextRun({
        text: part.slice(1, -1),
        bold: options?.defaultBold,
        italics: options?.defaultItalic,
        font: pureBlack ? 'Courier New' : 'Consolas',
        size: style.codeSize,
        color: style.color,
      });
    }
    return new TextRun({
      text: part,
      bold: options?.defaultBold,
      italics: options?.defaultItalic,
      font: style.font,
      size: style.size,
      color: style.color,
    });
  });
}

function isMarkdownTableSeparator(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = cleaned.split('|').map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitMarkdownTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function resolveHeadingBookmark(text: string): string | null {
  const cleaned = text.replace(/\*\*/g, '').trim();
  if (/^ВВЕДЕНИЕ$/i.test(cleaned)) return 'toc_intro';
  if (/^ЗАКЛЮЧЕНИЕ$/i.test(cleaned)) return 'toc_conclusion';
  if (/^СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ$/i.test(cleaned)) return 'toc_refs';
  if (/^ПРИЛОЖЕНИЯ$/i.test(cleaned)) return 'toc_app';
  const secMatch = cleaned.match(/^РАЗДЕЛ\s+(\d+)\./i);
  if (secMatch) return `toc_s${secMatch[1]}`;
  const subMatch = cleaned.match(/^(\d+)\.(\d+)\s/);
  if (subMatch) return `toc_s${subMatch[1]}_${subMatch[2]}`;
  return null;
}

class FieldInstruction extends XmlComponent {
  private readonly text: string;
  constructor(instruction: string) {
    super('w:instrText');
    this.text = instruction;
  }
  prepForXml(): { 'w:instrText': Array<{ _attr: { 'xml:space': string } } | string> } {
    return {
      'w:instrText': [{ _attr: { 'xml:space': 'preserve' } }, this.text],
    };
  }
}

class FieldRun extends Run {
  constructor(inner: XmlComponent, bold: boolean) {
    super({
      font: 'Times New Roman',
      size: 28,
      color: '000000',
      bold,
    });
    this.root.push(inner);
  }
}

function buildCachedPageRefRuns(bookmarkId: string, cachedPage: string, bold: boolean): Run[] {
  return [
    new FieldRun(
      new BuilderElement({
        name: 'w:fldChar',
        attributes: { fldCharType: { key: 'w:fldCharType', value: 'begin' } },
      }),
      bold
    ),
    new FieldRun(new FieldInstruction(` PAGEREF ${bookmarkId} \\h `), bold),
    new FieldRun(
      new BuilderElement({
        name: 'w:fldChar',
        attributes: { fldCharType: { key: 'w:fldCharType', value: 'separate' } },
      }),
      bold
    ),
    new TextRun({
      text: cachedPage,
      bold,
      font: 'Times New Roman',
      size: 28,
      color: '000000',
    }),
    new FieldRun(
      new BuilderElement({
        name: 'w:fldChar',
        attributes: { fldCharType: { key: 'w:fldCharType', value: 'end' } },
      }),
      bold
    ),
  ];
}

function buildDocxTable(headers: string[], rows: string[][], academicGost: boolean): Table {
  const borderSpec = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: academicGost ? '000000' : 'CBD5E1',
  };

  const tableBorders = {
    top: borderSpec,
    bottom: borderSpec,
    left: borderSpec,
    right: borderSpec,
    insideHorizontal: borderSpec,
    insideVertical: borderSpec,
  };

  const colWidths = academicGost ? computeGostColumnWidths(headers) : undefined;

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map(
      (header, idx) =>
        new TableCell({
          width: colWidths ? { size: colWidths[idx], type: WidthType.DXA } : undefined,
          shading: academicGost
            ? undefined
            : {
                type: ShadingType.CLEAR,
                color: 'auto',
                fill: 'EFF6FF',
              },
          margins: academicGost
            ? { top: 70, bottom: 70, left: 100, right: 100 }
            : { top: 100, bottom: 100, left: 120, right: 120 },
          children: [
            new Paragraph({
              alignment: academicGost ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: academicGost ? { before: 0, after: 0, line: 240 } : undefined,
              children: [
                new TextRun({
                  text: header.replace(/\*\*/g, ''),
                  bold: true,
                  font: 'Times New Roman',
                  size: academicGost ? 24 : 20, // 12pt header in GOST tables
                  color: academicGost ? '000000' : '0F172A',
                }),
              ],
            }),
          ],
        })
    ),
  });

  const dataRows = rows.map(
    (row) =>
      new TableRow({
        cantSplit: true,
        children: headers.map((_, idx) => {
          const cellText = row[idx] ?? '';
          return new TableCell({
            width: colWidths ? { size: colWidths[idx], type: WidthType.DXA } : undefined,
            margins: academicGost
              ? { top: 60, bottom: 60, left: 100, right: 100 }
              : { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: academicGost ? { before: 0, after: 0, line: 240 } : undefined,
                children: parseInlineRuns(cellText, academicGost ? 22 : 20, {
                  pureBlack: academicGost,
                }),
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: academicGost
      ? { size: GOST_PAGE.contentWidthTwips, type: WidthType.DXA }
      : { size: 100, type: WidthType.PERCENTAGE },
    layout: academicGost ? TableLayoutType.FIXED : undefined,
    columnWidths: colWidths,
    borders: tableBorders,
    rows: [headerRow, ...dataRows],
  });
}

function buildTitleSignatureBlock(lines: string[]): Table {
  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'FFFFFF',
  };
  const borderless = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
    insideHorizontal: noBorder,
    insideVertical: noBorder,
  };

  const leftColTwips = 4240; // ~44% empty left half
  const rightColTwips = GOST_PAGE.contentWidthTwips - leftColTwips; // 5399 twips (~56%)

  const rightParagraphs = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed === '<!-- SIG_LINE -->') {
      return new Paragraph({
        spacing: { before: 220, after: 40, line: 120 },
        border: {
          bottom: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: '000000',
            space: 1,
          },
        },
        children: [
          new TextRun({
            text: '',
            font: 'Times New Roman',
            size: 10,
          }),
        ],
      });
    }
    const isSignatureHint = trimmed === '(подпись)';
    const isUrl = /^https?:\/\//i.test(trimmed);
    const isDateLine = /^«___»/.test(trimmed);
    const isGradeLabel = /^Оценка:?$/i.test(trimmed);
    return new Paragraph({
      alignment: isSignatureHint ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: {
        before: isDateLine ? 80 : isGradeLabel ? 140 : 0,
        after: isSignatureHint ? 0 : isDateLine ? 60 : 50,
        line: 276,
      },
      children: parseInlineRuns(trimmed, isUrl ? 22 : 28, { pureBlack: true }),
    });
  });

  return new Table({
    width: { size: GOST_PAGE.contentWidthTwips, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [leftColTwips, rightColTwips],
    borders: borderless,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftColTwips, type: WidthType.DXA },
            borders: borderless,
            children: [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: rightColTwips, type: WidthType.DXA },
            borders: borderless,
            children: rightParagraphs,
          }),
        ],
      }),
    ],
  });
}

function buildTocParagraphs(lines: string[]): Paragraph[] {
  const TOC_RIGHT_TAB_TWIPS = GOST_PAGE.contentWidthTwips; // 9639 twips = 17.0 cm printable width
  const paragraphs: Paragraph[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('|');
    if (parts.length < 3) continue;

    const [kind, title, pageNum, bookmarkId] = parts;
    const indentLeft = kind === 'TOC_SUB2' ? 850 : kind === 'TOC_SUB' ? 425 : 0;
    const isBoldSection = kind === 'TOC_SECTION_BOLD';
    const pageText = pageNum.trim();
    const resolvedBookmark = bookmarkId?.trim() || resolveHeadingBookmark(title.trim());

    const trailingChildren: Array<TextRun | Run> = resolvedBookmark
      ? buildCachedPageRefRuns(resolvedBookmark, pageText, isBoldSection)
      : [
          new TextRun({
            text: pageText,
            bold: isBoldSection,
            font: 'Times New Roman',
            size: 28,
            color: '000000',
          }),
        ];

    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        indent: indentLeft > 0 ? { left: indentLeft } : undefined,
        spacing: { before: 0, after: 10, line: 276 },
        tabStops: [
          {
            type: TabStopType.RIGHT,
            position: TOC_RIGHT_TAB_TWIPS,
            leader: LeaderType.DOT,
          },
        ],
        children: [
          new TextRun({
            text: title.trim(),
            bold: isBoldSection,
            font: 'Times New Roman',
            size: 28,
            color: '000000',
          }),
          new TextRun({
            children: [new Tab()],
            bold: isBoldSection,
            font: 'Times New Roman',
            size: 28,
            color: '000000',
          }),
          ...trailingChildren,
        ],
      })
    );
  }

  return paragraphs;
}

export function buildDocxFromMarkdown(
  documentTitle: string,
  markdown: string,
  options?: DocxExportOptions
): Document {
  const isAcademicGost =
    options?.academicGost ??
    (/пояснительная записка/i.test(documentTitle) || markdown.includes('<!-- PAGE_BREAK -->'));

  const bodyFontSize = isAcademicGost ? 28 : 24; // 14pt for GOST, 12pt for standard reports
  const bodyLineSpacing = isAcademicGost ? 360 : 300; // 1.5 line spacing for GOST

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  type DocSectionBucket = {
    verticalAlign: (typeof VerticalAlignSection)[keyof typeof VerticalAlignSection];
    children: Array<Paragraph | Table>;
  };
  const sectionBuckets: DocSectionBucket[] = [
    { verticalAlign: VerticalAlignSection.TOP, children: [] },
  ];
  let lastWasExplicitPageBreak = false;
  let lastStartedAppendixCover = false;
  let i = 0;

  const currentChildren = () => sectionBuckets[sectionBuckets.length - 1].children;
  const pushItem = (item: Paragraph | Table) => {
    currentChildren().push(item);
    lastWasExplicitPageBreak = false;
    lastStartedAppendixCover = false;
  };

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Explicit page break marker (skip if transitioning into/out of a dedicated section)
    if (trimmed === '<!-- PAGE_BREAK -->') {
      const nextNonEmpty = (() => {
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[j].trim()) return lines[j].trim();
        }
        return '';
      })();
      if (isAcademicGost && nextNonEmpty === '<!-- APPENDIX_COVER -->') {
        i += 1;
        continue;
      }
      if (isAcademicGost && lastStartedAppendixCover) {
        sectionBuckets.push({ verticalAlign: VerticalAlignSection.TOP, children: [] });
        lastWasExplicitPageBreak = false;
        lastStartedAppendixCover = false;
        i += 1;
        continue;
      }
      currentChildren().push(
        new Paragraph({
          children: [new PageBreak()],
        })
      );
      lastWasExplicitPageBreak = true;
      lastStartedAppendixCover = false;
      i += 1;
      continue;
    }

    // Standalone horizontally & vertically centered "ПРИЛОЖЕНИЯ" separator sheet
    if (trimmed === '<!-- APPENDIX_COVER -->') {
      if (lastWasExplicitPageBreak && currentChildren().length > 0) {
        currentChildren().pop();
      }
      sectionBuckets.push({
        verticalAlign: VerticalAlignSection.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0, line: 360 },
            children: [
              new Bookmark({
                id: 'toc_app',
                children: [
                  new TextRun({
                    text: 'ПРИЛОЖЕНИЯ',
                    bold: true,
                    font: 'Times New Roman',
                    size: 32,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      });
      lastWasExplicitPageBreak = false;
      lastStartedAppendixCover = true;
      i += 1;
      continue;
    }

    // Title page right-aligned signature/metadata block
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
      pushItem(buildTitleSignatureBlock(sigLines));
      continue;
    }

    // TOC block with right-aligned dotted leaders + cached PAGEREF fields
    if (trimmed === '<!-- TOC_LIST -->') {
      i += 1;
      const tocLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '<!-- /TOC_LIST -->') {
        if (lines[i].trim() !== '') {
          tocLines.push(lines[i].trim());
        }
        i += 1;
      }
      i += 1;
      buildTocParagraphs(tocLines).forEach((p) => pushItem(p));
      continue;
    }

    // Centered single-line block marker (for GOST title page & formulas)
    if (trimmed === '<!-- CENTER -->') {
      i += 1;
      if (i < lines.length && lines[i].trim() !== '') {
        const centeredLine = lines[i].trim();
        pushItem(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: isAcademicGost
              ? { before: 20, after: 40, line: 276 }
              : { before: 80, after: 140, line: bodyLineSpacing },
            children: parseInlineRuns(centeredLine, bodyFontSize, { pureBlack: isAcademicGost }),
          })
        );
        i += 1;
      }
      continue;
    }

    // Calibrated vertical spacers for balanced full-page A4 Title Page
    if (
      trimmed === '<!-- SPACER_LG -->' ||
      trimmed === '<!-- SPACER_MD -->' ||
      trimmed === '<!-- SPACER_BOTTOM -->' ||
      trimmed === '<!-- SPACER -->'
    ) {
      const beforeTwips =
        trimmed === '<!-- SPACER_LG -->'
          ? 1450
          : trimmed === '<!-- SPACER_MD -->'
          ? 1200
          : trimmed === '<!-- SPACER_BOTTOM -->'
          ? 1550
          : 420;
      pushItem(
        new Paragraph({
          spacing: { before: beforeTwips, after: 0, line: 20 },
          children: [new TextRun({ text: '', size: 2 })],
        })
      );
      i += 1;
      continue;
    }

    // Code block (clean white background in GOST mode matching ОТЧЁТ ПП)
    if (trimmed.startsWith('```')) {
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      codeLines.forEach((cLine, cIdx) => {
        const isFirst = cIdx === 0;
        const isLast = cIdx === codeLines.length - 1;
        pushItem(
          new Paragraph({
            spacing: isAcademicGost
              ? { before: isFirst ? 80 : 0, after: isLast ? 100 : 0, line: 240 }
              : { before: 15, after: 15, line: 240 },
            shading: isAcademicGost
              ? undefined
              : {
                  type: ShadingType.CLEAR,
                  color: 'auto',
                  fill: 'F1F5F9',
                },
            children: [
              new TextRun({
                text: cLine || ' ',
                font: isAcademicGost ? 'Courier New' : 'Consolas',
                size: isAcademicGost ? 19 : 18,
                color: isAcademicGost ? '000000' : '0F172A',
              }),
            ],
          })
        );
      });
      continue;
    }

    // Horizontal rule -> omit gray line in academic GOST mode
    if (/^---+$/.test(trimmed)) {
      if (!isAcademicGost) {
        pushItem(
          new Paragraph({
            spacing: { before: 120, after: 120 },
            border: {
              bottom: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: 'CBD5E1',
                space: 4,
              },
            },
            children: [],
          })
        );
      }
      i += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      pushItem(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: isAcademicGost ? AlignmentType.CENTER : AlignmentType.LEFT,
          keepNext: true,
          spacing: isAcademicGost
            ? { before: 0, after: 200, line: 360 }
            : { before: 240, after: 180 },
          children: [
            new TextRun({
              text: trimmed.slice(2).replace(/\*\*/g, ''),
              bold: true,
              font: 'Times New Roman',
              size: isAcademicGost ? 28 : 32,
              color: isAcademicGost ? '000000' : '0F172A',
            }),
          ],
        })
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const h2Text = trimmed.slice(3).replace(/\*\*/g, '');
      const isSectionHeading = isAcademicGost && /^РАЗДЕЛ\s+\d+/i.test(h2Text);
      const isStandaloneGostTitle =
        isAcademicGost &&
        (/^(СОДЕРЖАНИЕ|ВВЕДЕНИЕ|ЗАКЛЮЧЕНИЕ|СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ|ПРИЛОЖЕНИЕ)/i.test(
          h2Text
        ) ||
          isSectionHeading);
      const bookmarkId = isAcademicGost ? resolveHeadingBookmark(h2Text) : null;
      const run = new TextRun({
        text: h2Text,
        bold: true,
        font: 'Times New Roman',
        size: 28,
        color: isAcademicGost ? '000000' : '1E3A8A',
      });

      pushItem(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          alignment: isStandaloneGostTitle ? AlignmentType.CENTER : AlignmentType.LEFT,
          keepNext: true,
          spacing: isAcademicGost
            ? { before: isStandaloneGostTitle ? 0 : 180, after: 160, line: 360 }
            : { before: 260, after: 140 },
          children: bookmarkId ? [new Bookmark({ id: bookmarkId, children: [run] })] : [run],
        })
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      const h3Text = trimmed.slice(4).replace(/\*\*/g, '');
      const bookmarkId = isAcademicGost ? resolveHeadingBookmark(h3Text) : null;
      const run = new TextRun({
        text: h3Text,
        bold: true,
        font: 'Times New Roman',
        size: isAcademicGost ? 28 : 25,
        color: isAcademicGost ? '000000' : '0F172A',
      });

      pushItem(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          alignment: AlignmentType.LEFT,
          indent: isAcademicGost ? { firstLine: GOST_PAGE.firstLineIndentTwips } : undefined,
          keepNext: true,
          spacing: isAcademicGost
            ? { before: 160, after: 100, line: 360 }
            : { before: 200, after: 100 },
          children: bookmarkId ? [new Bookmark({ id: bookmarkId, children: [run] })] : [run],
        })
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      pushItem(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          alignment: isAcademicGost ? AlignmentType.CENTER : AlignmentType.LEFT,
          keepNext: true,
          spacing: isAcademicGost
            ? { before: 140, after: 100, line: 360 }
            : { before: 160, after: 80 },
          children: [
            new TextRun({
              text: trimmed.slice(5).replace(/\*\*/g, ''),
              bold: true,
              italics: isAcademicGost,
              font: 'Times New Roman',
              size: isAcademicGost ? 28 : 24,
              color: isAcademicGost ? '000000' : '1E293B',
            }),
          ],
        })
      );
      i += 1;
      continue;
    }

    // Table caption ("Таблица X.X — ...")
    if (isAcademicGost && /^Таблица\s+[\dА-Я]+\.[\d]+\s+—/i.test(trimmed)) {
      pushItem(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          keepNext: true,
          spacing: { before: 120, after: 60, line: 360 },
          children: parseInlineRuns(trimmed, bodyFontSize, { pureBlack: true }),
        })
      );
      i += 1;
      continue;
    }

    // Markdown Table
    if (trimmed.startsWith('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1])) {
      const headers = splitMarkdownTableRow(raw);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitMarkdownTableRow(lines[i]));
        i += 1;
      }
      pushItem(buildDocxTable(headers, rows, isAcademicGost));
      pushItem(
        new Paragraph({
          spacing: isAcademicGost ? { before: 0, after: 100, line: 240 } : { after: 120 },
          children: [],
        })
      );
      continue;
    }

    // Bullet item: ГОСТ em-dash paragraph with 1.25 cm indent (matches ОТЧЁТ ПП p. 8, 17)
    if (trimmed.startsWith('- ')) {
      if (isAcademicGost) {
        pushItem(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { firstLine: GOST_PAGE.firstLineIndentTwips },
            spacing: { before: 0, after: 0, line: bodyLineSpacing },
            children: [
              new TextRun({
                text: '— ',
                font: 'Times New Roman',
                size: bodyFontSize,
                color: '000000',
              }),
              ...parseInlineRuns(trimmed.slice(2), bodyFontSize, { pureBlack: true }),
            ],
          })
        );
      } else {
        pushItem(
          new Paragraph({
            bullet: { level: 0 },
            alignment: AlignmentType.LEFT,
            spacing: { before: 40, after: 60, line: bodyLineSpacing },
            children: parseInlineRuns(trimmed.slice(2), bodyFontSize),
          })
        );
      }
      i += 1;
      continue;
    }

    // Numbered item
    if (/^\d+\.\s/.test(trimmed)) {
      pushItem(
        new Paragraph({
          alignment: isAcademicGost ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
          indent: isAcademicGost
            ? { firstLine: GOST_PAGE.firstLineIndentTwips }
            : { left: 360 },
          spacing: isAcademicGost
            ? { before: 0, after: 0, line: bodyLineSpacing }
            : { before: 40, after: 60, line: bodyLineSpacing },
          children: parseInlineRuns(trimmed, bodyFontSize, { pureBlack: isAcademicGost }),
        })
      );
      i += 1;
      continue;
    }

    // Regular paragraph (handle trailing two spaces as explicit line break)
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
      !(isAcademicGost && /^Таблица\s+[\dА-Я]+\.[\d]+\s+—/i.test(lines[i].trim())) &&
      !lines[i].trim().startsWith('<!--')
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    const runs: TextRun[] = [];
    let hasExplicitBreak = false;
    paraLines.forEach((pLine, idx) => {
      runs.push(...parseInlineRuns(pLine.trim(), bodyFontSize, { pureBlack: isAcademicGost }));
      if (idx < paraLines.length - 1) {
        if (pLine.endsWith('  ')) {
          hasExplicitBreak = true;
          runs.push(new TextRun({ break: 1 }));
        } else {
          runs.push(
            new TextRun({
              text: ' ',
              font: 'Times New Roman',
              size: bodyFontSize,
              color: isAcademicGost ? '000000' : '1E293B',
            })
          );
        }
      }
    });

    pushItem(
      new Paragraph({
        alignment:
          isAcademicGost && !hasExplicitBreak ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
        indent:
          isAcademicGost && !hasExplicitBreak
            ? { firstLine: GOST_PAGE.firstLineIndentTwips }
            : undefined,
        spacing: isAcademicGost
          ? { before: 0, after: 0, line: bodyLineSpacing }
          : { before: 40, after: 100, line: bodyLineSpacing },
        children: runs,
      })
    );
  }

  return new Document({
    title: documentTitle,
    creator: 'МетрикаКод',
    sections: sectionBuckets.map((bucket, idx) => ({
      properties: {
        type: idx === 0 ? undefined : SectionType.NEXT_PAGE,
        verticalAlign: bucket.verticalAlign,
        page: {
          size: {
            width: GOST_PAGE.widthTwips, // Exact A4 (210 mm)
            height: GOST_PAGE.heightTwips, // Exact A4 (297 mm)
          },
          margin: {
            top: GOST_PAGE.marginTopTwips, // 2 cm
            bottom: GOST_PAGE.marginBottomTwips, // 2 cm
            left: GOST_PAGE.marginLeftTwips, // 2.5 cm
            right: GOST_PAGE.marginRightTwips, // 1.5 cm
          },
        },
      },
      // No headers, no footers, no page frames per user requirement
      children: bucket.children,
    })),
  });
}

export async function generateDocxBlob(
  documentTitle: string,
  markdown: string,
  options?: DocxExportOptions
): Promise<Blob> {
  const doc = buildDocxFromMarkdown(documentTitle, markdown, options);
  return Packer.toBlob(doc);
}

export async function generateDocxUint8Array(
  documentTitle: string,
  markdown: string,
  options?: DocxExportOptions
): Promise<Uint8Array> {
  const doc = buildDocxFromMarkdown(documentTitle, markdown, options);
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}

export function buildPptxFromContext(context: DefenseContext): PptxGenJS {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = context.meta.studentName;
  pptx.company = context.meta.organizationName;
  pptx.subject = 'Оценка качества программного средства с помощью метрик и инспектирования кода';
  pptx.title = 'Презентация к защите — МетрикаКод';

  const slides = generatePresentationSlides(context);

  for (const s of slides) {
    const slide = pptx.addSlide();
    slide.background = { color: 'F8FAFC' };

    // Top dark architectural header strip
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.65,
      fill: { color: '0F172A' },
    });

    slide.addText(`Слайд ${s.number} из ${slides.length}`, {
      x: 0.5,
      y: 0.16,
      w: 3.0,
      h: 0.32,
      fontFace: 'Arial',
      fontSize: 11,
      color: 'CBD5E1',
      bold: true,
    });

    slide.addText(`${context.meta.studentName} · ${context.meta.groupName}`, {
      x: 4.5,
      y: 0.16,
      w: 5.0,
      h: 0.32,
      fontFace: 'Arial',
      fontSize: 11,
      color: 'CBD5E1',
      align: 'right',
    });

    // Cobalt accent line under header
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0.65,
      w: 10,
      h: 0.05,
      fill: { color: '1D4ED8' },
    });

    // Title & Subtitle
    slide.addText(s.title, {
      x: 0.55,
      y: 0.92,
      w: 8.9,
      h: 0.72,
      fontFace: 'Arial',
      fontSize: 22,
      bold: true,
      color: '0F172A',
      valign: 'top',
    });

    slide.addText(s.subtitle, {
      x: 0.55,
      y: 1.66,
      w: 8.9,
      h: 0.38,
      fontFace: 'Arial',
      fontSize: 13,
      color: '475569',
    });

    const hasMetricCard = Boolean(s.highlightMetric);
    const bulletWidth = hasMetricCard ? 5.65 : 8.9;

    // Bullets container card
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.55,
      y: 2.18,
      w: bulletWidth,
      h: 2.8,
      fill: { color: 'FFFFFF' },
      line: { color: 'E2E8F0', width: 1 },
      rectRadius: 0.08,
    });

    const bulletItems = s.bullets.map((b) => ({
      text: b,
      options: {
        bullet: true,
        breakLine: true,
        fontFace: 'Arial',
        fontSize: 13.5,
        color: '1E293B',
        paraSpaceAfter: 10,
      },
    }));

    slide.addText(bulletItems, {
      x: 0.78,
      y: 2.38,
      w: bulletWidth - 0.45,
      h: 2.45,
      valign: 'top',
    });

    // Optional Highlight Metric Card
    if (s.highlightMetric) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 6.45,
        y: 2.18,
        w: 3.0,
        h: 2.8,
        fill: { color: 'EFF6FF' },
        line: { color: 'BFDBFE', width: 1 },
        rectRadius: 0.08,
      });

      slide.addText(s.highlightMetric.label, {
        x: 6.65,
        y: 2.42,
        w: 2.6,
        h: 0.5,
        fontFace: 'Arial',
        fontSize: 12,
        color: '1E3A8A',
        bold: true,
      });

      slide.addText(s.highlightMetric.value, {
        x: 6.65,
        y: 3.05,
        w: 2.6,
        h: 0.75,
        fontFace: 'Arial',
        fontSize: 28,
        color: '1D4ED8',
        bold: true,
      });

      slide.addText(s.highlightMetric.caption, {
        x: 6.65,
        y: 3.95,
        w: 2.6,
        h: 0.7,
        fontFace: 'Arial',
        fontSize: 11,
        color: '475569',
      });
    }

    // Footer metadata line
    slide.addText(`Тема 6 · Оценка качества ПС (ПК 2.1, ПК 2.4, ПК 2.5) · ${context.meta.year} г.`, {
      x: 0.55,
      y: 5.18,
      w: 8.9,
      h: 0.3,
      fontFace: 'Arial',
      fontSize: 9.5,
      color: '64748B',
    });

    // Speaker notes
    slide.addNotes(s.speakerNotes);
  }

  return pptx;
}

export async function generatePptxBlob(context: DefenseContext): Promise<Blob> {
  const pptx = buildPptxFromContext(context);
  const output = await pptx.write({ outputType: 'blob' });
  return output as Blob;
}

export async function generatePptxUint8Array(context: DefenseContext): Promise<Uint8Array> {
  const pptx = buildPptxFromContext(context);
  const output = await pptx.write({ outputType: 'uint8array' });
  return output as Uint8Array;
}
