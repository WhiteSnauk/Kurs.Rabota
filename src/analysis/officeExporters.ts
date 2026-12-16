import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import PptxGenJS from 'pptxgenjs';
import { DefenseContext, generatePresentationSlides } from './documentGenerators';

function parseInlineRuns(text: string, baseSizeHalfPt = 24): TextRun[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return tokens.map((part) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return new TextRun({
        text: part.slice(2, -2),
        bold: true,
        font: 'Times New Roman',
        size: baseSizeHalfPt,
        color: '0F172A',
      });
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return new TextRun({
        text: part.slice(1, -1),
        font: 'Consolas',
        size: Math.max(18, baseSizeHalfPt - 2),
        color: '1E293B',
      });
    }
    return new TextRun({
      text: part,
      font: 'Times New Roman',
      size: baseSizeHalfPt,
      color: '1E293B',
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

function buildDocxTable(headers: string[], rows: string[][]): Table {
  const borderSpec = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const tableBorders = {
    top: borderSpec,
    bottom: borderSpec,
    left: borderSpec,
    right: borderSpec,
    insideHorizontal: borderSpec,
    insideVertical: borderSpec,
  };

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (header) =>
        new TableCell({
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: 'EFF6FF',
          },
          margins: { top: 100, bottom: 100, left: 120, right: 120 },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: header.replace(/\*\*/g, ''),
                  bold: true,
                  font: 'Times New Roman',
                  size: 20,
                  color: '0F172A',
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
        children: headers.map((_, idx) => {
          const cellText = row[idx] ?? '';
          return new TableCell({
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              new Paragraph({
                children: parseInlineRuns(cellText, 20),
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [headerRow, ...dataRows],
  });
}

export function buildDocxFromMarkdown(
  documentTitle: string,
  markdown: string
): Document {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const children: Array<Paragraph | Table> = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Code block
    if (trimmed.startsWith('```')) {
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      for (const cLine of codeLines) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'F1F5F9',
            },
            children: [
              new TextRun({
                text: cLine || ' ',
                font: 'Consolas',
                size: 18,
                color: '0F172A',
              }),
            ],
          })
        );
      }
      continue;
    }

    // Horizontal rule -> subtle spacer
    if (/^---+$/.test(trimmed)) {
      children.push(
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
      i += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 160 },
          children: [
            new TextRun({
              text: trimmed.slice(2).replace(/\*\*/g, ''),
              bold: true,
              font: 'Times New Roman',
              size: 32,
              color: '0F172A',
            }),
          ],
        })
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
          children: [
            new TextRun({
              text: trimmed.slice(3).replace(/\*\*/g, ''),
              bold: true,
              font: 'Times New Roman',
              size: 28,
              color: '1E3A8A',
            }),
          ],
        })
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: trimmed.slice(4).replace(/\*\*/g, ''),
              bold: true,
              font: 'Times New Roman',
              size: 25,
              color: '0F172A',
            }),
          ],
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
      children.push(buildDocxTable(headers, rows));
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      continue;
    }

    // Bullet item
    if (trimmed.startsWith('- ')) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 40, after: 60 },
          children: parseInlineRuns(trimmed.slice(2), 24),
        })
      );
      i += 1;
      continue;
    }

    // Numbered item
    if (/^\d+\.\s/.test(trimmed)) {
      children.push(
        new Paragraph({
          spacing: { before: 40, after: 60 },
          indent: { left: 360 },
          children: parseInlineRuns(trimmed, 24),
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
      !/^---+$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    const runs: TextRun[] = [];
    paraLines.forEach((pLine, idx) => {
      runs.push(...parseInlineRuns(pLine.trim(), 24));
      if (idx < paraLines.length - 1) {
        if (pLine.endsWith('  ')) {
          runs.push(new TextRun({ break: 1 }));
        } else {
          runs.push(new TextRun({ text: ' ', font: 'Times New Roman', size: 24 }));
        }
      }
    });

    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 60, after: 100, line: 300 },
        children: runs,
      })
    );
  }

  return new Document({
    title: documentTitle,
    creator: 'МетрикаКод',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1134, // 2 cm
              bottom: 1134,
              left: 1417, // 2.5 cm (ГОСТ)
              right: 850, // 1.5 cm (ГОСТ)
            },
          },
        },
        children,
      },
    ],
  });
}

export async function generateDocxBlob(
  documentTitle: string,
  markdown: string
): Promise<Blob> {
  const doc = buildDocxFromMarkdown(documentTitle, markdown);
  return Packer.toBlob(doc);
}

export async function generateDocxUint8Array(
  documentTitle: string,
  markdown: string
): Promise<Uint8Array> {
  const doc = buildDocxFromMarkdown(documentTitle, markdown);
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
