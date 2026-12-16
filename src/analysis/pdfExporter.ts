import * as pdfMakeNs from 'pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import vfsFonts from 'pdfmake/build/vfs_fonts';
import {
  CodeMetrics,
  InspectionFinding,
  MetricDelta,
  StudentMeta,
} from './types';

export interface PdfInspectionAndCodeParams {
  presetTitle: string;
  meta: StudentMeta;
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  deltas: MetricDelta[];
  beforeFindings: InspectionFinding[];
  afterFindings: InspectionFinding[];
  manualFindings: InspectionFinding[];
  refactoredCode: string;
  appliedTransformations?: string[];
  codeSectionTitle?: string;
}

type PdfMakeRuntime = {
  createPdf: (docDefinition: TDocumentDefinitions) => {
    getBuffer: () => Promise<Uint8Array>;
    getBlob?: () => Promise<Blob>;
  };
  addVirtualFileSystem?: (vfs: Record<string, unknown>) => void;
  setFonts?: (fonts: Record<string, Record<string, string>>) => void;
  setLocalAccessPolicy?: (cb: (path: string) => boolean) => void;
  setUrlAccessPolicy?: (cb: (url: string) => boolean) => void;
};

let initialized = false;

function getPdfMakeRuntime(): PdfMakeRuntime {
  const mod = pdfMakeNs as unknown as { default?: PdfMakeRuntime } & PdfMakeRuntime;
  const runtime: PdfMakeRuntime = mod.default ?? mod;

  if (!initialized) {
    if (typeof runtime.addVirtualFileSystem === 'function') {
      const fontsObj = (vfsFonts as unknown as { default?: Record<string, unknown> })?.default ?? vfsFonts;
      if (fontsObj && typeof fontsObj === 'object') {
        runtime.addVirtualFileSystem(fontsObj as Record<string, unknown>);
      }
    } else if (typeof runtime.setFonts === 'function') {
      // Node.js runtime (used in unit tests)
      if (typeof runtime.setLocalAccessPolicy === 'function') {
        runtime.setLocalAccessPolicy(() => true);
      }
      if (typeof runtime.setUrlAccessPolicy === 'function') {
        runtime.setUrlAccessPolicy(() => false);
      }
      const cwd = typeof process !== 'undefined' && typeof process.cwd === 'function' ? process.cwd() : '.';
      const fontDir = `${cwd}/node_modules/pdfmake/build/fonts/Roboto`;
      runtime.setFonts({
        Roboto: {
          normal: `${fontDir}/Roboto-Regular.ttf`,
          bold: `${fontDir}/Roboto-Medium.ttf`,
          italics: `${fontDir}/Roboto-Italic.ttf`,
          bolditalics: `${fontDir}/Roboto-MediumItalic.ttf`,
        },
      });
    }
    initialized = true;
  }

  return runtime;
}

function formatCodeWithLineNumbers(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const width = String(lines.length).length;
  return lines
    .map((line, index) => {
      const num = String(index + 1).padStart(width, ' ');
      return `${num} | ${line}`;
    })
    .join('\n');
}

function buildPdfDocDefinition(params: PdfInspectionAndCodeParams): TDocumentDefinitions {
  const today = new Date().toLocaleDateString('ru-RU');
  const combinedBefore = [...params.beforeFindings, ...params.manualFindings];
  const criticalBefore = combinedBefore.filter((f) => f.severity === 'Критический').length;
  const eliminationRate =
    combinedBefore.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((combinedBefore.length - params.afterFindings.length) / combinedBefore.length) * 100)
          )
        )
      : 100;

  const keyDeltaRows = params.deltas.slice(0, 12).map((d) => [
    { text: d.label, style: 'tableCell' },
    { text: `${d.before} ${d.unit}`.trim(), style: 'tableCellNum', alignment: 'right' as const },
    { text: `${d.after} ${d.unit}`.trim(), style: 'tableCellNumBold', alignment: 'right' as const },
    {
      text: `${d.diff > 0 ? `+${d.diff}` : d.diff} (${d.percentChange > 0 ? `+${d.percentChange}%` : `${d.percentChange}%`})`,
      style: d.improved ? 'tableCellSuccess' : 'tableCellWarn',
      alignment: 'right' as const,
    },
    { text: d.normThreshold, style: 'tableCellMuted' },
  ]);

  const beforeFindingRows = combinedBefore.map((f) => [
    { text: `${f.id}\n${f.ruleId}`, style: 'tableCellMono' },
    {
      text: f.severity,
      style:
        f.severity === 'Критический'
          ? 'tableCellDanger'
          : f.severity === 'Средний'
          ? 'tableCellWarn'
          : 'tableCellMuted',
    },
    { text: String(f.line), style: 'tableCellNum', alignment: 'right' as const },
    { text: `${f.message}\nФрагмент: ${f.snippet}`, style: 'tableCell' },
    { text: f.recommendation, style: 'tableCellMuted' },
    { text: f.status, style: 'tableCell' },
  ]);

  const afterFindingRows = params.afterFindings.map((f) => [
    { text: `${f.id}\n${f.ruleId}`, style: 'tableCellMono' },
    { text: f.severity, style: 'tableCellWarn' },
    { text: String(f.line), style: 'tableCellNum', alignment: 'right' as const },
    { text: f.message, style: 'tableCell' },
    { text: f.recommendation, style: 'tableCellMuted' },
  ]);

  const content: TDocumentDefinitions['content'] = [
    {
      text: 'ОТЧЁТ ПО РЕЗУЛЬТАТАМ ИНСПЕКЦИИ И РЕФАКТОРИНГУ КОДА',
      style: 'docTitle',
    },
    {
      text: `${params.meta.projectTitle} · ПК 2.1, ПК 2.4, ПК 2.5`,
      style: 'docSubtitle',
    },
    {
      table: {
        widths: [140, '*'],
        body: [
          [{ text: 'Объект оценки:', style: 'metaLabel' }, { text: params.presetTitle, style: 'metaValue' }],
          [{ text: 'Исполнитель:', style: 'metaLabel' }, { text: `${params.meta.studentName} (гр. ${params.meta.groupName})`, style: 'metaValue' }],
          [{ text: 'Руководитель:', style: 'metaLabel' }, { text: params.meta.supervisorName, style: 'metaValue' }],
          [{ text: 'Организация:', style: 'metaLabel' }, { text: params.meta.organizationName, style: 'metaValue' }],
          [{ text: 'Репозиторий Git:', style: 'metaLabel' }, { text: params.meta.repoUrl, style: 'metaValue' }],
          [{ text: 'Дата выгрузки:', style: 'metaLabel' }, { text: today, style: 'metaValue' }],
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 6, 0, 14],
    },

    { text: '1. Сравнительная таблица метрик качества (До / После)', style: 'sectionHeader' },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['*', 58, 58, 78, 72],
        body: [
          [
            { text: 'Метрика', style: 'tableHeader' },
            { text: 'До', style: 'tableHeader', alignment: 'right' },
            { text: 'После', style: 'tableHeader', alignment: 'right' },
            { text: 'Изменение', style: 'tableHeader', alignment: 'right' },
            { text: 'Норматив', style: 'tableHeader' },
          ],
          ...keyDeltaRows,
        ],
      },
      layout: {
        fillColor: (rowIndex) => (rowIndex === 0 ? '#1E293B' : rowIndex % 2 === 1 ? '#F8FAFC' : null),
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#E2E8F0',
      },
      margin: [0, 4, 0, 14],
    },

    { text: '2. Результаты инспекции кода по стандартам ST-01 — ST-10', style: 'sectionHeader' },
    {
      text: `Всего замечаний в исходном коде: ${combinedBefore.length} (критических: ${criticalBefore}). Остаточных замечаний в отрефакторенной версии: ${params.afterFindings.length} (устранено ${eliminationRate}% дефектов).`,
      style: 'paragraph',
    },
  ];

  if (beforeFindingRows.length > 0) {
    content.push({
      text: '2.1. Замечания, выявленные в исходной версии кода',
      style: 'subSectionHeader',
    });
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [52, 58, 28, '*', 110, 54],
        body: [
          [
            { text: 'ID / Код', style: 'tableHeader' },
            { text: 'Критичность', style: 'tableHeader' },
            { text: 'Стр.', style: 'tableHeader', alignment: 'right' },
            { text: 'Несоответствие', style: 'tableHeader' },
            { text: 'Рекомендация', style: 'tableHeader' },
            { text: 'Статус', style: 'tableHeader' },
          ],
          ...beforeFindingRows,
        ],
      },
      layout: {
        fillColor: (rowIndex) => (rowIndex === 0 ? '#1E293B' : rowIndex % 2 === 1 ? '#F8FAFC' : null),
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#E2E8F0',
      },
      margin: [0, 4, 0, 12],
    });
  } else {
    content.push({
      text: 'В исходном коде не обнаружено нарушений правил ST-01–ST-10.',
      style: 'paragraphSuccess',
    });
  }

  content.push({
    text: '2.2. Итог инспекции отрефакторенного кода',
    style: 'subSectionHeader',
  });

  if (afterFindingRows.length === 0) {
    content.push({
      text: 'Нарушений стандартов кодирования ST-01–ST-10 в отрефакторенном программном коде не выявлено (0 замечаний). Все пороги качества соблюдены.',
      style: 'paragraphSuccess',
      margin: [0, 2, 0, 12],
    });
  } else {
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [56, 62, 30, '*', 125],
        body: [
          [
            { text: 'ID / Код', style: 'tableHeader' },
            { text: 'Критичность', style: 'tableHeader' },
            { text: 'Стр.', style: 'tableHeader', alignment: 'right' },
            { text: 'Остаточное замечание', style: 'tableHeader' },
            { text: 'Рекомендация', style: 'tableHeader' },
          ],
          ...afterFindingRows,
        ],
      },
      layout: {
        fillColor: (rowIndex) => (rowIndex === 0 ? '#1E293B' : rowIndex % 2 === 1 ? '#F8FAFC' : null),
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#E2E8F0',
      },
      margin: [0, 4, 0, 12],
    });
  }

  if (params.appliedTransformations && params.appliedTransformations.length > 0) {
    content.push({
      text: '3. Применённые рекомендации и преобразования кода',
      style: 'sectionHeader',
    });
    content.push({
      ul: params.appliedTransformations.map((item) => ({ text: item, style: 'listItem' })),
      margin: [0, 2, 0, 12],
    });
  }

  content.push({
    text: params.codeSectionTitle ?? '4. Листинг отрефакторенного программного кода',
    style: 'sectionHeader',
    pageBreak: 'before',
  });
  content.push({
    text: `Индекс поддерживаемости MI = ${params.afterMetrics.maintainabilityIndex} · Функций: ${params.afterMetrics.functionCount} · Макс. сложность McCabe: ${params.afterMetrics.maxCyclomaticComplexity}`,
    style: 'paragraphMuted',
  });
  content.push({
    table: {
      widths: ['*'],
      body: [
        [
          {
            text: formatCodeWithLineNumbers(params.refactoredCode),
            style: 'codeBlock',
            preserveLeadingSpaces: true,
          },
        ],
      ],
    },
    layout: {
      fillColor: () => '#F8FAFC',
      hLineColor: () => '#CBD5E1',
      vLineColor: () => '#CBD5E1',
      paddingLeft: () => 8,
      paddingRight: () => 8,
      paddingTop: () => 8,
      paddingBottom: () => 8,
    },
  });

  return {
    pageSize: 'A4',
    pageMargins: [34, 36, 34, 38],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9.5,
      color: '#0F172A',
    },
    footer: (currentPage, pageCount) => ({
      text: `МетрикаКод · ${params.meta.studentName} (${params.meta.groupName}) · Стр. ${currentPage} из ${pageCount}`,
      alignment: 'right',
      fontSize: 8,
      color: '#64748B',
      margin: [34, 8, 34, 0],
    }),
    content,
    styles: {
      docTitle: {
        fontSize: 14,
        bold: true,
        color: '#0F172A',
        margin: [0, 0, 0, 3],
      },
      docSubtitle: {
        fontSize: 9.5,
        color: '#475569',
        margin: [0, 0, 0, 8],
      },
      metaLabel: {
        fontSize: 8.5,
        bold: true,
        color: '#475569',
      },
      metaValue: {
        fontSize: 8.5,
        color: '#0F172A',
      },
      sectionHeader: {
        fontSize: 11.5,
        bold: true,
        color: '#1D4ED8',
        margin: [0, 6, 0, 5],
      },
      subSectionHeader: {
        fontSize: 10,
        bold: true,
        color: '#1E293B',
        margin: [0, 4, 0, 3],
      },
      paragraph: {
        fontSize: 9,
        lineHeight: 1.35,
        color: '#1E293B',
        margin: [0, 2, 0, 6],
      },
      paragraphMuted: {
        fontSize: 8.5,
        color: '#475569',
        margin: [0, 0, 0, 6],
      },
      paragraphSuccess: {
        fontSize: 9,
        bold: true,
        color: '#047857',
        margin: [0, 2, 0, 6],
      },
      listItem: {
        fontSize: 8.5,
        lineHeight: 1.35,
        color: '#1E293B',
        margin: [0, 1, 0, 2],
      },
      tableHeader: {
        fontSize: 8,
        bold: true,
        color: '#FFFFFF',
      },
      tableCell: {
        fontSize: 8,
        color: '#0F172A',
      },
      tableCellMuted: {
        fontSize: 7.5,
        color: '#475569',
      },
      tableCellMono: {
        fontSize: 7.5,
        bold: true,
        color: '#1E293B',
      },
      tableCellNum: {
        fontSize: 8,
        color: '#334155',
      },
      tableCellNumBold: {
        fontSize: 8,
        bold: true,
        color: '#0F172A',
      },
      tableCellSuccess: {
        fontSize: 8,
        bold: true,
        color: '#047857',
      },
      tableCellWarn: {
        fontSize: 8,
        bold: true,
        color: '#B45309',
      },
      tableCellDanger: {
        fontSize: 8,
        bold: true,
        color: '#B91C1C',
      },
      codeBlock: {
        fontSize: 7.5,
        lineHeight: 1.28,
        color: '#0F172A',
      },
    },
  };
}

export async function generateInspectionAndCodePdfUint8Array(
  params: PdfInspectionAndCodeParams
): Promise<Uint8Array> {
  const runtime = getPdfMakeRuntime();
  const docDef = buildPdfDocDefinition(params);
  const created = runtime.createPdf(docDef);
  const buffer = await created.getBuffer();
  return new Uint8Array(buffer);
}

export async function generateInspectionAndCodePdfBlob(
  params: PdfInspectionAndCodeParams
): Promise<Blob> {
  const bytes = await generateInspectionAndCodePdfUint8Array(params);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}
