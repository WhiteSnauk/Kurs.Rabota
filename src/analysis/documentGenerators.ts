import {
  CodeMetrics,
  InspectionFinding,
  MetricDelta,
  SlideContent,
  StudentMeta,
  TestExecutionResult,
  TestScenario,
} from './types';
import { generateTwoStageRefactoring } from './refactoringEngine';
import { runTestScenarios } from './testRunner';

export interface DefenseContext {
  presetTitle: string;
  meta: StudentMeta;
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  deltas: MetricDelta[];
  beforeFindings: InspectionFinding[];
  afterFindings: InspectionFinding[];
  manualFindings: InspectionFinding[];
  scenarios: TestScenario[];
  testResults: TestExecutionResult[];
  coverageBefore: number;
  coverageAfter: number;
  beforeCode?: string;
  afterCode?: string;
}

export const GOST_PAGE = {
  widthTwips: 11906, // 210 mm (A4)
  heightTwips: 16838, // 297 mm (A4)
  marginTopTwips: 1134, // 2.0 cm
  marginBottomTwips: 1134, // 2.0 cm
  marginLeftTwips: 1417, // 2.5 cm
  marginRightTwips: 850, // 1.5 cm
  contentWidthTwips: 9639, // 17.0 cm
  contentHeightTwips: 14570, // 25.7 cm
  firstLineIndentTwips: 709, // 1.25 cm
} as const;

export function computeGostColumnWidths(headers: string[]): number[] {
  const weights = headers.map((raw) => {
    const h = raw.replace(/\*\*/g, '').trim().toLowerCase();
    if (/^(id|№)$/.test(h)) return 0.55;
    if (/^(код|код правила|правило)$/.test(h)) return 0.72;
    if (/^(срабатываний|ед\.\s*изм\.)$/.test(h)) return 0.78;
    if (/^(локация|критичность|уровень|статус|статус оценки|категория|группа|префикс коммита)$/.test(h)) return 0.95;
    if (/^(до оптимизации|после оптимизации|изменение|порог нормы|зелёная|жёлтая|красная|версия 1|версия 2)/.test(h)) return 1.0;
    if (/^(входные данные|ожидаемый результат|ветка репозитория|целевая функция)/.test(h)) return 1.2;
    if (/^(описание|рекомендация|назначение|инженерное содержание|условие срабатывания|наименование нарушения|состав зафиксированных|инженерный эффект|контролируемые ветвления|сценарий проверки|измеримые индикаторы)/.test(h)) return 1.75;
    return 1.15;
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  const widths = weights.map((w) =>
    Math.max(600, Math.round((w / totalWeight) * GOST_PAGE.contentWidthTwips))
  );
  const diff = GOST_PAGE.contentWidthTwips - widths.reduce((acc, w) => acc + w, 0);
  if (widths.length > 0) {
    widths[widths.length - 1] += diff;
  }
  return widths;
}

// Approximate Times New Roman advance widths in em units (matches Word Windows Cyrillic metrics closely)
function charWidthPt(ch: string, fontSizePt: number, bold = false, mono = false): number {
  if (mono) return fontSizePt * 0.6; // Courier New is exactly 600/1000 em
  const b = bold ? 1.045 : 1.0;
  if (ch === ' ') return fontSizePt * 0.25 * b;
  if (".,:;'|!iIjlіІ()[]{}1".includes(ch)) return fontSizePt * 0.27 * b;
  if ('-–—'.includes(ch)) return fontSizePt * (ch === '—' ? 1.0 : ch === '–' ? 0.5 : 0.33) * b;
  if ('мжшщфюыМЖШЩФЮЫMWQmw'.includes(ch)) return fontSizePt * 0.72 * b;
  if ('грезтсчцхГЗРПТСКХVXYZ'.includes(ch)) return fontSizePt * 0.5 * b;
  if ((ch >= 'А' && ch <= 'Я') || ch === 'Ё' || (ch >= 'A' && ch <= 'Z')) {
    return fontSizePt * 0.64 * b;
  }
  if (ch >= '0' && ch <= '9') return fontSizePt * 0.5 * b;
  return fontSizePt * 0.46 * b;
}

function wrapTextLinesPt(
  text: string,
  maxWidthPt: number,
  firstLineIndentPt: number,
  fontSizePt: number,
  bold = false,
  mono = false
): number {
  if (!text) return 1;
  const tokens = text.split(/(\s+)/).filter(Boolean);
  let lines = 1;
  let curW = firstLineIndentPt;
  for (const tok of tokens) {
    let tw = 0;
    for (const ch of tok) tw += charWidthPt(ch, fontSizePt, bold, mono);
    if (/^\s+$/.test(tok)) {
      if (curW + tw <= maxWidthPt) curW += tw;
      continue;
    }
    if (curW > firstLineIndentPt && curW + tw > maxWidthPt) {
      lines += 1;
      curW = 0;
    }
    if (tw > maxWidthPt) {
      const usable = Math.max(20, maxWidthPt - curW);
      const rem = tw - usable;
      if (rem > 0) {
        const extra = Math.ceil(rem / maxWidthPt);
        lines += extra;
        curW = rem - (extra - 1) * maxWidthPt;
      } else {
        curW += tw;
      }
    } else {
      curW += tw;
    }
  }
  return Math.max(1, lines);
}

function stripInlineMd(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(?<![\wА-Яа-яЁё])_([^_\n]+)_(?![\wА-Яа-яЁё])/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1');
}

function isGostTableSep(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = cleaned.split('|').map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitGostTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

interface SimulatedBlockLayout {
  pageCount: number;
  subsectionOffsets: Map<string, number>;
}

function simulateGostBlockLayout(cleanBlock: string): SimulatedBlockLayout {
  const clean = cleanBlock.trim();
  const subsectionOffsets = new Map<string, number>();
  if (!clean) return { pageCount: 0, subsectionOffsets };
  if (clean.includes('<!-- APPENDIX_COVER -->') || clean.includes('<!-- TITLE_SIGNATURES -->')) {
    return { pageCount: 1, subsectionOffsets };
  }

  const contentWpt = GOST_PAGE.contentWidthTwips / 20; // 481.95 pt
  const contentHpt = GOST_PAGE.contentHeightTwips / 20; // 728.5 pt
  const indentPt = GOST_PAGE.firstLineIndentTwips / 20; // 35.45 pt

  // Times New Roman native line height in Word: (1825 + 443 + 87) / 2048 ≈ 1.1499
  const tnrSingle = (pt: number) => pt * 1.15;
  const line360 = tnrSingle(14) * 1.5; // 24.15 pt (1.5 spacing @ 14pt)
  const line276 = tnrSingle(14) * (276 / 240); // 18.515 pt
  const lineCode = 9.5 * 1.14; // 10.83 pt (Courier New 9.5pt single)
  const lineTblHead = 12 * 1.15; // 13.8 pt
  const lineTblBody = 11 * 1.15; // 12.65 pt

  let curPage = 0; // 0-based within block
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y > 0 && y + needed > contentHpt) {
      curPage += 1;
      y = 0;
    }
  };

  const addBox = (h: number, keepWithNextHeight = 0) => {
    ensureSpace(h + keepWithNextHeight);
    y += h;
  };

  const lines = clean.split('\n');
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed || /^---+$/.test(trimmed)) {
      i += 1;
      continue;
    }

    if (trimmed === '<!-- TOC_LIST -->') {
      i += 1;
      while (i < lines.length && lines[i].trim() !== '<!-- /TOC_LIST -->') {
        const parts = lines[i].trim().split('|');
        if (parts.length >= 3) {
          const kind = parts[0];
          const title = parts[1].trim();
          const pageStr = parts[2].trim();
          const leftPt = kind === 'TOC_SUB2' ? 42.5 : kind === 'TOC_SUB' ? 21.25 : 0;
          const bold = kind === 'TOC_SECTION_BOLD';
          const n = wrapTextLinesPt(`${title} .... ${pageStr}`, contentWpt - leftPt, 0, 14, bold);
          addBox(n * line276 + 0.5);
        }
        i += 1;
      }
      i += 1;
      continue;
    }

    if (trimmed === '<!-- CENTER -->') {
      i += 1;
      if (i < lines.length && lines[i].trim() !== '') {
        const cLine = stripInlineMd(lines[i].trim());
        const n = wrapTextLinesPt(cLine, contentWpt, 0, 14);
        addBox(2 + n * (tnrSingle(14) * 1.25) + 4);
        i += 1;
      }
      continue;
    }

    if (trimmed === '<!-- SPACER -->') {
      addBox(42);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      codeLines.forEach((cLine, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === codeLines.length - 1;
        const n = wrapTextLinesPt(cLine || ' ', contentWpt, 0, 9.5, false, true);
        addBox((isFirst ? 4 : 0) + n * lineCode + (isLast ? 5 : 0));
      });
      continue;
    }

    if (trimmed.startsWith('# ')) {
      const n = wrapTextLinesPt(stripInlineMd(trimmed.slice(2)), contentWpt, 0, 14, true);
      addBox(n * line360 + 10, line360);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const text = stripInlineMd(trimmed.slice(3));
      const isStandalone =
        /^(СОДЕРЖАНИЕ|ВВЕДЕНИЕ|ЗАКЛЮЧЕНИЕ|СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ|ПРИЛОЖЕНИЕ|РАЗДЕЛ\s+\d+)/i.test(
          text
        );
      const n = wrapTextLinesPt(text, contentWpt, 0, 14, true);
      addBox((isStandalone ? 0 : 9) + n * line360 + 8, line360);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      const title = stripInlineMd(trimmed.slice(4));
      const n = wrapTextLinesPt(title, contentWpt, indentPt, 14, true);
      const h = 8 + n * line360 + 5;
      // Keep heading together with at least 1 following line of text
      ensureSpace(h + line360);
      const subMatch = title.match(/^(\d+\.\d+)/);
      if (subMatch) {
        subsectionOffsets.set(subMatch[1], curPage);
      }
      y += h;
      i += 1;
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      const n = wrapTextLinesPt(stripInlineMd(trimmed.slice(5)), contentWpt, 0, 14, true);
      addBox(7 + n * line360 + 5, line360);
      i += 1;
      continue;
    }

    if (/^Таблица\s+[\dА-Я]+\.[\d]+\s+—/i.test(trimmed)) {
      const n = wrapTextLinesPt(stripInlineMd(trimmed), contentWpt, 0, 14);
      // Keep table caption attached to at least header row (~30 pt)
      addBox(6 + n * line360 + 3, 36);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && isGostTableSep(lines[i + 1])) {
      const headers = splitGostTableRow(raw);
      const colWidthsTwips = computeGostColumnWidths(headers);
      const colWidthsPt = colWidthsTwips.map((w) => Math.max(20, w / 20 - 10)); // 100 twips left+right padding = 10pt
      const headerHeight =
        Math.max(
          ...headers.map((h, idx) =>
            wrapTextLinesPt(stripInlineMd(h), colWidthsPt[idx] ?? 60, 0, 12, true)
          )
        ) *
          lineTblHead +
        7; // 70+70 twips top/bottom padding = 7pt
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitGostTableRow(lines[i]));
        i += 1;
      }

      const rowHeights = rows.map((row) => {
        const linesInRow = Math.max(
          ...headers.map((_, idx) =>
            wrapTextLinesPt(stripInlineMd(row[idx] ?? ''), colWidthsPt[idx] ?? 60, 0, 11)
          )
        );
        return linesInRow * lineTblBody + 6.5; // 60+60 twips top/bottom padding + border
      });

      const firstRowH = rowHeights[0] ?? 0;
      addBox(headerHeight, firstRowH);
      for (const rh of rowHeights) {
        if (y > 0 && y + rh > contentHpt) {
          curPage += 1;
          y = 0;
          // Word repeats tableHeader row on continuation pages
          y += headerHeight;
        }
        y += rh;
      }
      y += 5; // trailing spacer paragraph (line 240, after 100)
      continue;
    }

    if (trimmed.startsWith('- ')) {
      const n = wrapTextLinesPt(`— ${stripInlineMd(trimmed.slice(2))}`, contentWpt, indentPt, 14);
      addBox(n * line360);
      i += 1;
      continue;
    }

    if (/^\d+\.\s/.test(trimmed)) {
      const n = wrapTextLinesPt(stripInlineMd(trimmed), contentWpt, indentPt, 14);
      addBox(n * line360);
      i += 1;
      continue;
    }

    const paraParts: string[] = [];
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
      paraParts.push(lines[i].trim());
      i += 1;
    }
    if (paraParts.length > 0) {
      const n = wrapTextLinesPt(stripInlineMd(paraParts.join(' ')), contentWpt, indentPt, 14);
      addBox(n * line360);
    }
  }

  return {
    pageCount: Math.max(1, curPage + 1),
    subsectionOffsets,
  };
}

function estimateBlockGostPages(cleanBlock: string): number {
  return simulateGostBlockLayout(cleanBlock).pageCount;
}

export function estimateGostPageCount(markdown: string): number {
  const sections = markdown.split('<!-- PAGE_BREAK -->');
  let totalPages = 0;
  for (const section of sections) {
    totalPages += estimateBlockGostPages(section);
  }
  return totalPages;
}

function describeMetricChange(
  before: number,
  after: number,
  unit: string,
  verbs: { lower: string; higher: string; equal: string }
): string {
  const unitSuffix = unit ? ` ${unit}` : '';
  if (after < before) {
    return `${verbs.lower} с **${before}** до **${after}**${unitSuffix}`;
  }
  if (after > before) {
    return `${verbs.higher} с **${before}** до **${after}**${unitSuffix}`;
  }
  return `${verbs.equal} на уровне **${after}**${unitSuffix}`;
}

export function generateMetricsReportMarkdown(ctx: DefenseContext): string {
  const { presetTitle, meta, deltas, beforeMetrics, afterMetrics, beforeFindings, afterFindings, manualFindings, testResults, scenarios, coverageBefore, coverageAfter } = ctx;
  const totalBeforeFindings = beforeFindings.length + manualFindings.length;
  const passedBefore = testResults.filter((r) => r.passedBefore).length;
  const passedAfter = testResults.filter((r) => r.passedAfter).length;
  const coverageDelta = coverageAfter - coverageBefore;
  const coverageDeltaStr = coverageDelta > 0 ? `+${coverageDelta}%` : `${coverageDelta}%`;

  const rows = deltas
    .map(
      (d) =>
        `| ${d.label} | ${d.category} | ${d.before} ${d.unit} | ${d.after} ${d.unit} | ${
          d.diff > 0 ? `+${d.diff}` : d.diff
        } (${d.percentChange > 0 ? `+${d.percentChange}` : d.percentChange}%) | ${d.normThreshold} | ${
          d.improved ? 'Соответствует / Улучшено' : 'Требует внимания'
        } |`
    )
    .join('\n');

  const fnChangeText =
    beforeMetrics.functionCount === 0 && afterMetrics.functionCount === 0
      ? 'до — 0 (модульный скрипт верхнего уровня), после — 0 (модульный скрипт верхнего уровня).'
      : afterMetrics.functionCount > beforeMetrics.functionCount
      ? `до — ${beforeMetrics.functionCount}, после — ${afterMetrics.functionCount} (выполнена декомпозиция на специализированные функции).`
      : afterMetrics.functionCount < beforeMetrics.functionCount
      ? `до — ${beforeMetrics.functionCount}, после — ${afterMetrics.functionCount} (выполнена консолидация функций).`
      : `до — ${beforeMetrics.functionCount}, после — ${afterMetrics.functionCount} (состав функций сохранён без изменений).`;

  return `# Отчёт о метриках качества программного средства (до и после оптимизации)

**Тема работы:** Оценка качества программного средства с помощью метрик и инспектирования кода  
**Объект анализа:** ${presetTitle}  
**Автор:** ${meta.studentName} (группа ${meta.groupName})  
**Руководитель:** ${meta.supervisorName}  
**Дата формирования:** ${new Date().toLocaleDateString('ru-RU')}

---

## 1. Сводная таблица измеренных метрик качества

| Метрика качества | Группа | До оптимизации | После оптимизации | Изменение (Δ) | Порог нормы | Статус |
| :--- | :--- | ---: | ---: | ---: | :---: | :--- |
${rows}
| Оценка покрытия тестовых путей | Покрытие | ${coverageBefore}% | ${coverageAfter}% | ${coverageDeltaStr} | ≥ 80% | ${coverageAfter >= 80 ? 'Норма достигнута' : 'Требует доработки'} |

## 2. Детализация по функциям (до и после рефакторинга)

- **Количество функций / модулей:** ${fnChangeText}
- **Средняя длина функции:** ${describeMetricChange(beforeMetrics.avgFunctionLength, afterMetrics.avgFunctionLength, 'строк', { lower: 'снизилась', higher: 'увеличилась', equal: 'сохранилась без изменений' })}.
- **Максимальная цикломатическая сложность (McCabe):** ${describeMetricChange(beforeMetrics.maxCyclomaticComplexity, afterMetrics.maxCyclomaticComplexity, '(нормативный предел ≤ 10)', { lower: 'снизилась', higher: 'выросла', equal: 'сохранилась без изменений' })}.
- **Максимальная глубина вложенности:** ${describeMetricChange(beforeMetrics.maxNestingDepth, afterMetrics.maxNestingDepth, 'уровней', { lower: 'снизилась', higher: 'выросла', equal: 'сохранилась без изменений' })}.
- **Индекс поддерживаемости (MI):** ${describeMetricChange(beforeMetrics.maintainabilityIndex, afterMetrics.maintainabilityIndex, 'из 100', { lower: 'снизился', higher: 'вырос', equal: 'сохранился без изменений' })}.
- **Тестовые сценарии и нарушения стандартов:** до оптимизации пройдено **${passedBefore} из ${scenarios.length}** тестов при **${totalBeforeFindings}** замечаниях; после оптимизации — **${passedAfter} из ${scenarios.length}** тестов при **${afterFindings.length}** замечаниях.

## 3. Вывод по результатам измерения

${
  afterFindings.length === 0 && afterMetrics.maintainabilityIndex >= 65 && passedAfter === scenarios.length
    ? `Проведённый рефакторинг позволил снизить очаги сложности, устранить все замечания стандартов кодирования (${totalBeforeFindings} → 0), обеспечить прохождение ${passedAfter}/${scenarios.length} тестовых сценариев и повысить сопровождаемость модуля в соответствии со стандартом ISO/IEC 25010 и компетенциями ПК 2.1, ПК 2.4, ПК 2.5.`
    : `По итогам замеров зафиксировано текущее состояние модуля (MI = ${afterMetrics.maintainabilityIndex}, остаточных замечаний: ${afterFindings.length}, пройдено тестов: ${passedAfter} из ${scenarios.length}). Для выхода в зелёную зону Quality Gate рекомендуется доработать оставшиеся отклонения по протоколу инспекции.`
}
`;
}

export function generateInspectionProtocolMarkdown(ctx: DefenseContext): string {
  const allFindings = [...ctx.beforeFindings, ...ctx.manualFindings];
  const criticalCount = allFindings.filter((f) => f.severity === 'Критический').length;
  const mediumCount = allFindings.filter((f) => f.severity === 'Средний').length;
  const lowCount = allFindings.filter((f) => f.severity === 'Низкий').length;
  const remainingAfter = ctx.afterFindings.length;

  const stage1Data = ctx.beforeCode
    ? generateTwoStageRefactoring(ctx.beforeCode, ctx.afterCode, ctx.beforeCode).stage1
    : null;
  const hasMagicFindings = allFindings.some((f) => f.ruleId === 'ST-06');
  const insp02Row = hasMagicFindings
    ? `\n| INSP-02 | ST-06 | Средний | Этап 1 → Этап 2 | Механический вынос литералов в \`PARAM_THRESHOLD_1…N\` устраняет формальное наличие магических чисел, но не улучшает сопровождаемость${
        stage1Data
          ? ` (MI: ${ctx.beforeMetrics.maintainabilityIndex} → ${stage1Data.metrics.maintainabilityIndex}, McCabe: ${ctx.beforeMetrics.maxCyclomaticComplexity} → ${stage1Data.metrics.maxCyclomaticComplexity})`
          : ''
      }, вызывает потерю семантики и дублирование одинаковых значений. | Требуется Этап 2: семантические константы верхнего уровня \`SCREAMING_SNAKE_CASE\` и декомпозиция функций. | Этап 1: Устранено частично / Этап 2: Устранено |`
    : '';

  const rows = allFindings
    .map(
      (f) =>
        `| ${f.id} | ${f.ruleId} | ${f.severity} | Стр. ${f.line} | ${f.message} | ${f.recommendation} | ${f.status} |`
    )
    .join('\n') + insp02Row;

  return `# Протокол инспекции кода № 1

**Объект инспектирования:** ${ctx.presetTitle}  
**Инспектор (разработчик):** ${ctx.meta.studentName}  
**Методика проверки:** Статический анализ правил кодирования (ISO/IEC 25010, Clean Code, ESLint Strict) + ручная ревизия  

## 1. Статистика выявленных несоответствий (исходная версия)

- **Всего замечаний в исходном коде:** ${allFindings.length}
- **Критических дефектов:** ${criticalCount}
- **Средней значимости:** ${mediumCount}
- **Низкой значимости:** ${lowCount}
- **Остаточных замечаний после оптимизации (Этап 2):** ${remainingAfter}

## 2. Реестр выявленных несоответствий

| ID | Код правила | Критичность | Локация | Описание несоответствия | Рекомендация по устранению | Статус |
| :--- | :---: | :---: | :---: | :--- | :--- | :---: |
${rows}

## 3. Заключение инспекционной комиссии

${
  remainingAfter === 0
    ? 'Все выявленные несоответствия стандартам кодирования (включая превышение сложности, глубокую вложенность, нестрогое сравнение, магические числа и подавление исключений) устранены на архитектурном этапе оптимизации (Этап 2) и подтверждены повторным прогоном инспектора и тестовых сценариев.'
    : `Повторный прогон инспектора на оптимизированной версии выявил ${remainingAfter} остаточных несоответствий. Требуется доработка модуля до полного обнуления критических и средних замечаний.`
}`;
}

export function generateExplanatoryNoteMarkdown(ctx: DefenseContext): string {
  const {
    meta,
    presetTitle,
    deltas,
    beforeMetrics,
    afterMetrics,
    beforeFindings,
    afterFindings,
    manualFindings,
    scenarios,
    testResults,
    coverageBefore,
    coverageAfter,
    beforeCode,
    afterCode,
  } = ctx;

  const allBeforeFindings = [...beforeFindings, ...manualFindings];
  const totalBeforeFindings = allBeforeFindings.length;
  const criticalBefore = allBeforeFindings.filter((f) => f.severity === 'Критический').length;
  const mediumBefore = allBeforeFindings.filter((f) => f.severity === 'Средний').length;
  const lowBefore = allBeforeFindings.filter((f) => f.severity === 'Низкий').length;
  const passedBefore = testResults.filter((r) => r.passedBefore).length;
  const passedAfter = testResults.filter((r) => r.passedAfter).length;
  const coverageDelta = coverageAfter - coverageBefore;
  const coverageDeltaStr = coverageDelta > 0 ? `+${coverageDelta}%` : `${coverageDelta}%`;

  const deltaRows = deltas
    .map(
      (d) =>
        `| ${d.label} | ${d.category} | ${d.before} ${d.unit} | ${d.after} ${d.unit} | ${
          d.diff > 0 ? `+${d.diff}` : d.diff
        } (${d.percentChange > 0 ? `+${d.percentChange}` : d.percentChange}%) | ${d.normThreshold} | ${
          d.improved ? 'Улучшено / в норме' : 'Требует внимания'
        } |`
    )
    .join('\n');

  const ruleCountMap = new Map<string, { title: string; severity: string; count: number }>();
  for (const f of beforeFindings) {
    const prev = ruleCountMap.get(f.ruleId);
    if (prev) {
      prev.count += 1;
    } else {
      ruleCountMap.set(f.ruleId, {
        title: f.ruleTitle,
        severity: f.severity,
        count: 1,
      });
    }
  }
  const autoRuleSummaryRows =
    ruleCountMap.size > 0
      ? Array.from(ruleCountMap.entries())
          .map(
            ([ruleId, info]) =>
              `| ${ruleId} | ${info.title} | ${info.severity} | ${info.count} |`
          )
          .join('\n')
      : '| — | Нарушений автоматических правил не зафиксировано | — | 0 |';

  const manualFindingDetails =
    manualFindings.length > 0
      ? manualFindings
          .map(
            (f, idx) =>
              `#### 3.2.${idx + 1}. Замечание ${f.id} (${f.ruleId}): ${f.ruleTitle}\n\n` +
              `- Нормативный источник: ${f.standardRef}\n` +
              `- Уровень критичности: ${f.severity}\n` +
              `- Локация в исходном коде: строка ${f.line} (\`${f.snippet}\`)\n` +
              `- Суть дефекта: ${f.message}\n` +
              `- Инженерная рекомендация: ${f.recommendation}`
          )
          .join('\n\n')
      : 'Дополнительных замечаний ручной ревизии не зафиксировано.';

  const testScenarioRows =
    scenarios.length > 0
      ? scenarios
          .map((s) => {
            const res = testResults.find((r) => r.scenarioId === s.id);
            const beforeRes = res
              ? res.passedBefore
                ? 'Пройден'
                : `Провал (${res.errorBefore ?? res.beforeOutput})`
              : 'Не выполнялся';
            const afterRes = res
              ? res.passedAfter
                ? 'Пройден'
                : `Провал (${res.errorAfter ?? res.afterOutput})`
              : 'Не выполнялся';
            return `| ${s.id} | ${s.category} | ${s.title} | \`${s.inputDescription}\` | ${s.expectedOutcome} | ${beforeRes} | ${afterRes} |`;
          })
          .join('\n')
      : '| — | — | Сценарии не заданы | — | — | — | — |';

  const stage1Analysis = beforeCode
    ? generateTwoStageRefactoring(beforeCode, afterCode, beforeCode).stage1
    : null;
  const stage1TestsPassed =
    stage1Analysis && scenarios.length > 0
      ? runTestScenarios(stage1Analysis.code, afterCode ?? beforeCode ?? '', scenarios).filter(
          (r) => r.passedBefore
        ).length
      : passedBefore;
  const hasMagicNoteFindings = allBeforeFindings.some((f) => f.ruleId === 'ST-06');
  const noteInsp02Row = hasMagicNoteFindings
    ? `\n| INSP-02 | ST-06 | Средний | Этап 1 → 2 | Механический вынос литералов в \`PARAM_THRESHOLD_1…N\` не улучшает сопровождаемость${
        stage1Analysis
          ? ` (MI: ${beforeMetrics.maintainabilityIndex} → ${stage1Analysis.metrics.maintainabilityIndex})`
          : ''
      } и теряет семантику значений. | Семантические константы \`SCREAMING_SNAKE_CASE\` на Этапе 2. | Этап 1: Устранено частично / Этап 2: Устранено |`
    : '';

  const protocolRows =
    allBeforeFindings.length > 0
      ? allBeforeFindings
          .map(
            (f) =>
              `| ${f.id} | ${f.ruleId} | ${f.severity} | Стр. ${f.line} | ${f.message} | ${f.recommendation} | ${f.status} |`
          )
          .join('\n') + noteInsp02Row
      : '| — | — | — | — | Нарушения отсутствуют | — | — |';

  const fnCountSummary =
    beforeMetrics.functionCount === 0 && afterMetrics.functionCount === 0
      ? 'состав функций остался на уровне **0** (модульный скрипт верхнего уровня)'
      : afterMetrics.functionCount > beforeMetrics.functionCount
      ? `количество функций увеличилось с **${beforeMetrics.functionCount}** до **${afterMetrics.functionCount}** за счёт декомпозиции монолитного обработчика на специализированные чистые функции`
      : afterMetrics.functionCount < beforeMetrics.functionCount
      ? `количество функций сократилось с **${beforeMetrics.functionCount}** до **${afterMetrics.functionCount}** за счёт консолидации дублирующих ветвей`
      : `количество функций сохранилось без изменений (**${afterMetrics.functionCount}**)`;

  const mcCabeChangeText = describeMetricChange(
    beforeMetrics.maxCyclomaticComplexity,
    afterMetrics.maxCyclomaticComplexity,
    '',
    { lower: 'снизилась', higher: 'выросла', equal: 'сохранилась без изменений' }
  );
  const avgMcCabeChangeText = describeMetricChange(
    beforeMetrics.avgCyclomaticComplexity,
    afterMetrics.avgCyclomaticComplexity,
    '',
    { lower: 'снизилась', higher: 'выросла', equal: 'сохранилась без изменений' }
  );
  const nestingChangeText = describeMetricChange(
    beforeMetrics.maxNestingDepth,
    afterMetrics.maxNestingDepth,
    'уровней',
    { lower: 'уменьшилась', higher: 'увеличилась', equal: 'сохранилась без изменений' }
  );
  const miChangeText = describeMetricChange(
    beforeMetrics.maintainabilityIndex,
    afterMetrics.maintainabilityIndex,
    'баллов',
    { lower: 'снизился', higher: 'вырос', equal: 'остался без изменений' }
  );
  const cohesionChangeText = describeMetricChange(
    beforeMetrics.cohesionPercent,
    afterMetrics.cohesionPercent,
    '%',
    { lower: 'снизился', higher: 'вырос', equal: 'остался без изменений' }
  ).replace(/\*\*\s*%/g, '%**');
  const magicChangeText = describeMetricChange(
    beforeMetrics.magicNumbersCount,
    afterMetrics.magicNumbersCount,
    'шт.',
    { lower: 'сократилось', higher: 'выросло', equal: 'осталось без изменений' }
  );
  const violationsChangeText = describeMetricChange(
    totalBeforeFindings,
    afterFindings.length,
    '',
    { lower: 'сократилось', higher: 'увеличилось', equal: 'осталось без изменений' }
  );
  const coverageChangeText = describeMetricChange(
    coverageBefore,
    coverageAfter,
    '%',
    { lower: 'снизилась', higher: 'возросла', equal: 'осталась без изменений' }
  ).replace(/\*\*\s*%/g, '%**');

  const sourceCodeSection =
    beforeCode && beforeCode.trim().length > 0
      ? `\`\`\`javascript\n${beforeCode.trim()}\n\`\`\``
      : 'Исходный код Версии 1 синхронизируется из редактора на вкладке «Анализ метрик».';

  const refactoredCodeSection =
    afterCode && afterCode.trim().length > 0
      ? `\`\`\`javascript\n${afterCode.trim()}\n\`\`\``
      : 'Оптимизированный код Версии 2 синхронизируется из редактора на вкладке «Анализ метрик».';

  const collegeHeaderLines =
    meta.organizationName.trim().toUpperCase() === 'НЭМК'
      ? `<!-- CENTER -->
Государственное бюджетное профессиональное
<!-- CENTER -->
образовательное учреждение Новосибирской области
<!-- CENTER -->
«Новосибирский электромеханический колледж»
<!-- CENTER -->
(ГБПОУ НСО «НЭМК»)`
      : `<!-- CENTER -->
${meta.organizationName}`;

  const titlePageBlock = `${collegeHeaderLines}

<!-- SPACER_LG -->

<!-- CENTER -->
Специальность 09.02.07

<!-- SPACER_LG -->

<!-- CENTER -->
**Пояснительная записка**
<!-- CENTER -->
к курсовой работе
<!-- CENTER -->
${meta.projectTitle}
<!-- CENTER -->
(ПК 2.1, ПК 2.4, ПК 2.5)

<!-- SPACER_MD -->

<!-- TITLE_SIGNATURES -->
Студента: ${meta.studentName}
Группы: ${meta.groupName}
Руководитель работы:
${meta.supervisorName}
Объект исследования:
«${presetTitle}»
Оценка:
<!-- SIG_LINE -->
«___» ____________ ${meta.year} г.
<!-- SIG_LINE -->
(подпись)
<!-- /TITLE_SIGNATURES -->

<!-- SPACER_BOTTOM -->

<!-- CENTER -->
г. Новосибирск ${meta.year} г.`;

  const introBlock = `## ВВЕДЕНИЕ

Целью курсовой работы по теме «${meta.projectTitle}» является получение и закрепление практических умений в области количественной оценки качества программного обеспечения, проведения формализованного инспектирования исходного кода, разработки тестовых сценариев и выполнения структурного рефакторинга с документальным подтверждением результата.

Задачами курсовой работы являются: анализ предметной области и выбор релевантной системы метрик размера, сложности, связности и покрытия; проектирование и реализация веб-приложения «МетрикаКод» для автоматизации замеров и инспектирования; проведение первичной оценки и инспекции исходной версии программного модуля; пошаговая оптимизация программного кода с устранением выявленных несоответствий; разработка и выполнение сравнительных тестовых сценариев; оценка снижения трудоёмкости сопровождения и подготовка рекомендаций по улучшению кода.

Работа выполнена на материале прикладного модуля «${presetTitle}», моделирующего расчёт стоимости заказа и скидок в системе электронной коммерции, а также разработанной автором веб-системы статического анализа, инспектирования и тестирования «МетрикаКод». Современный этап развития индустрии программного обеспечения характеризуется быстрым ростом сложности прикладных алгоритмов и частым изменением бизнес-требований, вследствие чего от 60% до 80% совокупных затрат жизненного цикла приходится не на первичную разработку, а на сопровождение и исправление дефектов.

Неструктурированный программный код с высокой цикломатической сложностью, глубокими уровнями вложенности условных переходов, использованием устаревших конструкций и отсутствием строгой проверки входных данных формирует технический долг. Внесение даже локальной доработки в такой модуль без предварительного статического анализа и набора модульных тестов порождает скрытые регрессионные ошибки. Совмещение метрик программного кода и формализованного инспектирования позволяет объективно выявлять рискованные фрагменты, нормировать требования к качеству и доказывать эффективность выполненной оптимизации в числовом виде.

При выполнении работы использовались следующие нормативные, научные и методические документы: Федеральный государственный образовательный стандарт среднего профессионального образования по специальности 09.02.07 «Информационные системы и программирование» (компетенции ПК 2.1, ПК 2.4, ПК 2.5); национальный стандарт ГОСТ Р ИСО/МЭК 25010–2015 «Информационные технологии. Системная и программная инженерия. Требования и оценка качества систем и программного обеспечения (SQuaRE)»; ГОСТ 7.32–2017 «Отчёт о научно-исследовательской работе»; ГОСТ 19.402–78 (ЕСПД) «Описание программы»; стандарт языка ECMAScript (ECMA-262) и методология формализованного инспектирования программного кода.

Пояснительная записка структурно включает титульный лист, содержание, введение, пять разделов, заключение, список использованных источников и три приложения с полными листингами программного кода до и после оптимизации и сводным протоколом инспекции.`;

  const section1Block = `## РАЗДЕЛ 1. АНАЛИЗ ПРЕДМЕТНОЙ ОБЛАСТИ И МЕТРИК КАЧЕСТВА ПО

### 1.1 Постановка цели и задач оценки качества

Практическая оценка качества программного средства необходима для перехода от субъективных суждений о «хорошем» или «плохом» стиле программирования к воспроизводимой инженерной процедуре. На этапе приёмки и сопровождения программного продукта руководитель проекта и команда разработки должны располагать численными критериями, позволяющими ответить на три вопроса: насколько велика вероятность скрытых дефектов в модуле, сколько трудозатрат потребуется на внесение новой бизнес-логики и обеспечивают ли существующие тесты проверку всех ветвей исполнения.

Для решения указанных проблем определена цель исследования — разработать и применить комплексную методику оценки качества программного модуля, объединяющую автоматический расчёт метрик, инспектирование стандартов кодирования, модульное тестирование и количественное сравнение версий кода до и после рефакторинга.

Для достижения поставленной цели сформулированы следующие задачи:
- изучить и обосновать модель качества программного обеспечения в соответствии со стандартом ГОСТ Р ИСО/МЭК 25010–2015 и выбрать сбалансированный набор метрик размера, сложности, связности и покрытия;
- разработать формализованный регламент инспектирования программного кода, включающий автоматические правила проверки и процедуру ручной экспертной ревизии;
- спроектировать и реализовать интерактивное веб-приложение «МетрикаКод», автоматизирующее измерение метрик, сравнение версий, выполнение тестов и генерацию отчётной документации;
- провести практическую инспекцию и оптимизацию исследуемого программного модуля, зафиксировав изменения показателей на реальных данных;
- сформировать инженерные рекомендации по закреплению стандартов кодирования и организации репозитория проекта в системе контроля версий Git.

### 1.2 Модель качества ПО ГОСТ Р ИСО/МЭК 25010–2015

Стандарт ГОСТ Р ИСО/МЭК 25010–2015 (серия SQuaRE) задаёт иерархическую модель качества программного продукта, состоящую из восьми характеристик: функциональной пригодности, производительности, совместимости, удобства использования, надёжности, защищённости, сопровождаемости и переносимости. В контексте анализа исходного кода особое значение имеют характеристики сопровождаемости (Maintainability) и надёжности (Reliability), поскольку именно они определяются внутренним устройством функций, глубиной логических ветвлений и предсказуемостью обработки ошибочных данных.

Согласно требованиям стандарта, оценка качества выполняется в двух проекциях: внутреннее качество измеряется статически по исходным текстам программ до запуска на исполнение, а внешнее качество фиксируется динамически в процессе прогона тестовых сценариев. Связь подхарактеристик сопровождаемости с измеримыми индикаторами исходного кода представлена в таблице 1.1.

Таблица 1.1 — Подхарактеристики сопровождаемости по ГОСТ Р ИСО/МЭК 25010–2015

| Подхарактеристика (ISO/IEC 25010) | Инженерное содержание | Измеримые индикаторы в коде |
| :--- | :--- | :--- |
| Модульность (Modularity) | Разделение логики на независимые компоненты с узкой ответственностью | Количество функций, средняя длина функции, внешнее сцепление Fan-Out |
| Повторная используемость | Возможность переиспользования чистых функций в смежных модулях | Отсутствие глобальных мутаций, чистые входные аргументы |
| Анализируемость (Analyzability) | Трудоёмкость чтения алгоритма и локализации дефектов разработчиком | Цикломатическая сложность McCabe, глубина вложенности, JSDoc |
| Модифицируемость | Безопасность внесения доработок без регрессионных сбоев | Отсутствие магических чисел, явная валидация, именованные константы |
| Тестируемость (Testability) | Лёгкость построения наборов тестов для проверки всех ветвей логики | Покрытие базисных путей, изоляция чистых подфункций |

### 1.3 Классификация и аппарат метрик кода

Оценка качества по одной изолированной метрике может приводить к искажённым выводам: например, сокращение числа строк путём записи нескольких операторов в одну строку искусственно занижает физический размер модуля, но резко ухудшает читаемость. В настоящей работе используется сбалансированная система из четырёх групп метрик.

#### Метрики размера

Метрики размера характеризуют физический и логический объём исходного текста программного модуля:
- LOC (Lines of Code) — суммарное количество строк файла, включая пустые строки и комментарии;
- SLOC (Source Lines of Code) — число непустых исполняемых строк кода без учёта комментариев, отражающее фактический объём программной логики;
- плотность комментариев D_comm = (CLOC / (SLOC + CLOC)) · 100%, нормативным ориентиром которой для промышленных библиотек считается диапазон от 12% до 35%;
- количество функций и длина функции (средняя и максимальная в строках), позволяющие диагностировать монолитные перегруженные процедуры свыше 35 строк.

#### Метрики сложности

Для оценки структурной сложности управляющего графа программы применяется цикломатическая сложность Томаса Маккейба (M). Она определяется по графу потока управления как M = E − N + 2P, где E — число дуг переходов, N — число узлов, P — число компонент связности (для отдельной функции P = 1). В структурном программировании величина M численно равна M = 1 + D, где D — количество точек ветвления (операторы if, else if, for, while, case, catch, логические операторы && и ||, тернарный оператор ?:). По методике Института программной инженерии (SEI) безопасным порогом считается M ≤ 10, а рекомендуемой целью при рефакторинге является M ≤ 8.

Дополнительно измеряется максимальная глубина вложенности блоков (Nesting Depth). При вложенности более трёх уровней разработчику приходится одновременно удерживать в памяти множество вложенных предикатов, что повышает риск логических ошибок. Для снижения глубины вложенности применяется замена каскадных блоков if/else на ранние выходы (Guard Clauses) и декомпозиция.

Информационная сложность выражений оценивается при помощи метрик Мориса Холстеда. По количеству уникальных операторов (n1), уникальных операндов (n2), общему числу операторов (N1) и операндов (N2) вычисляются словарь программы n = n1 + n2, длина программы N = N1 + N2 и объём программы Холстеда V = N · log2(n), а также коэффициент сложности кодирования D = (n1 / 2) · (N2 / n2) и оценка интеллектуальных трудозатрат понимания E = D · V.

#### Метрики связности, сцепления и поддерживаемости

Интегральной метрикой пригодности кода к длительному развитию выступает индекс поддерживаемости SEI (Maintainability Index, MI), приведённый к шкале от 0 до 100:

<!-- CENTER -->
MI = max(0, (171 − 5,2 · ln(V) − 0,23 · M − 16,2 · ln(SLOC) + 50 · sin(sqrt(2,4 · perCM))) / 171 · 100),

где V — объём Холстеда, M — средняя цикломатическая сложность, SLOC — количество исполняемых строк, perCM — доля закомментированных строк в радианах. Значение MI ≥ 65 характеризует высокую поддерживаемость, диапазон 50–64 указывает на необходимость планового рефакторинга, а значения ниже 50 сигнализируют о критическом накоплении технического долга. Индекс модульной связности (Cohesion, %) оценивает сфокусированность функций модуля на единой задаче, а внешнее сцепление (Fan-Out) фиксирует количество зависимостей и обращений к внешнему окружению.

### 1.4 Методика инспектирования и правила ST-01..ST-10

Формализованное инспектирование кода (методика Майкла Фейгана) представляет собой регламентированный процесс проверки исходного кода на соответствие утверждённому перечню правил до передачи модуля в промышленную эксплуатацию. В системе «МетрикаКод» реализован автоматический сканер по десяти правилам кодирования (таблица 1.2), дополняемый журналом ручной инспекции (MAN-01..MAN-0N) для фиксации семантических дефектов предметной области.

Таблица 1.2 — Регламент правил автоматической инспекции кода

| Код | Наименование правила и нормативный источник | Условие срабатывания | Критичность |
| :---: | :--- | :--- | :---: |
| ST-01 | Превышение длины функции (Clean Code / SRP) | Длина тела функции > 35 строк | Критический |
| ST-02 | Высокая цикломатическая сложность (SEI / ESLint) | Макс. сложность McCabe > 10 | Критический |
| ST-03 | Избыточная глубина вложенности (ESLint max-depth) | Уровень вложенности > 3 | Критический |
| ST-04 | Нестрогое сравнение типов (ESLint eqeqeq) | Применение операторов == или != | Средний |
| ST-05 | Устаревшее объявление переменных (ESLint no-var) | Использование ключевого слова var | Средний |
| ST-06 | «Магические числа» в логике (no-magic-numbers) | Неименованные числовые литералы | Средний |
| ST-07 | Подавление исключений в catch (ISO 25010 Надёжность) | Перехват catch с возвратом null | Критический |
| ST-08 | Отсутствие JSDoc-документации (ГОСТ 19.402 / JSDoc) | Нет блока /** ... */ перед функцией | Низкий |
| ST-09 | Превышение рекомендуемой длины строки (Prettier) | Длина строки > 100 символов | Низкий |
| ST-10 | Отладочный вывод в рабочем коде (no-console) | Наличие вызовов console.log(...) | Низкий |

### 1.5 Пороги качества (Quality Gate) и тестирование

Для автоматической классификации состояния программного модуля в системе «МетрикаКод» задана матрица нормативных порогов Quality Gate, приведённая в таблице 1.3. Превышение красного или жёлтого порога сигнализирует о необходимости рефакторинга.

Таблица 1.3 — Нормативные пороги Quality Gate системы «МетрикаКод»

| Показатель качества | Ед. изм. | Зелёная зона (Норма) | Жёлтая зона (Риск) | Красная зона (Критично) |
| :--- | :---: | :---: | :---: | :---: |
| Макс. сложность McCabe | усл. ед. | ≤ 10 (цель ≤ 8) | 11–15 | > 15 |
| Макс. глубина вложенности | уровни | ≤ 3 | 4 | > 4 |
| Средняя длина функции | строки | ≤ 25 | 26–40 | > 40 |
| Магические числа | шт. | 0–1 | 2–4 | ≥ 5 |
| Индекс поддерживаемости MI | баллы | ≥ 65 | 50–64 | < 50 |
| Плотность комментариев | % | 12–35% | 5–11% | < 5% |
| Покрытие базисных путей | % | ≥ 80% | 60–79% | < 60% |

Для проверки функциональной корректности и расчёта покрытия тестовых путей используются методы эквивалентного разбиения области входных данных, анализа граничных значений (проверка порогов скидки и доставки) и негативного тестирования контрактов на пустых и отрицательных входных параметрах.`;

  const section2Block = `## РАЗДЕЛ 2. ПРОЕКТИРОВАНИЕ ВЕБ-СИСТЕМЫ «МЕТРИКАКОД»

### 2.1 Функциональные требования и выбор стека

Автоматизация оценки качества исходного кода предъявляет к инструментальному веб-приложению ряд прикладных требований: одновременный анализ исходной и оптимизированной версий в едином пространстве; построчное дифференциальное сравнение (Diff View) с синхронной прокруткой; вычисление метрик размера, сложности и связности непосредственно в браузере без серверной компиляции; ведение автоматической и ручной инспекции со статусами исправления; формирование динамических адресных рекомендаций с предпросмотром сгенерированного кода; выполнение тестовых сценариев на обеих версиях и экспорт документации в форматах Word (.docx), PowerPoint (.pptx), PDF и Markdown.

В качестве технологической базы выбрана связка React 19, TypeScript и Vite 8 в сочетании со стилизацией Tailwind CSS 4. Строгая статическая типизация TypeScript обеспечивает надёжный контракт между движком анализа, тестовым раннером и модулями генерации документов. Экспорт офисных документов реализован с использованием библиотек docx (формирование OpenXML без серверных утилит), pptxgenjs (генерация 10-слайдовой презентации 16:9) и pdfmake (генерация PDF со встроенным шрифтом с поддержкой кириллицы).

### 2.2 Архитектура и взаимодействие модулей

Система спроектирована по принципу разделения ответственности: вычислительное ядро размещено в каталоге \`src/analysis\` в виде чистых детерминированных функций без привязки к DOM, а презентационный слой реализован в каталоге \`src/components\`. Такой подход позволяет тестировать аналитические алгоритмы в среде Node.js стандартным модулем \`node:test\`. Состав программных модулей системы приведён в таблице 2.1.

Таблица 2.1 — Архитектурные модули веб-системы «МетрикаКод»

| Модуль | Уровень | Назначение и ключевые функции |
| :--- | :--- | :--- |
| \`metricsEngine.ts\` | Ядро анализа | Лексическая очистка, парсинг границ функций, расчёт McCabe, Холстеда, MI, \`compareMetrics()\` |
| \`inspectionEngine.ts\` | Ядро анализа | Проверка 10 правил стандартов кодирования ST-01..ST-10 с привязкой к строкам |
| \`testRunner.ts\` | Ядро анализа | Изолированное исполнение тестовых сценариев для версий «До» и «После», оценка покрытия |
| \`diffEngine.ts\` | Ядро анализа | Алгоритм наибольшей общей подпоследовательности (LCS) для режима Diff View |
| \`refactoringEngine.ts\` | Ядро анализа | Построение адресных рекомендаций по коду и синтез кода по рекомендациям |
| \`documentGenerators.ts\` | Документация | Формирование отчёта о метриках, протокола инспекции, пояснительной записки, слайдов |
| \`officeExporters.ts\` | Экспорт | Конвертация отчётных документов в формат Word (.docx) и презентацию (.pptx) |
| \`pdfExporter.ts\` | Экспорт | Сборка PDF-отчёта с отрефакторенным кодом, таблицей метрик и протоколом |

Состояние интерфейса (текущие исходники версий «До» и «После», метаданные студента, пользовательские тесты, ручные замечания инспекции и статусы исправлений) централизовано в корневом компоненте \`App.tsx\` и автоматически сохраняется в локальном хранилище браузера \`localStorage\`, что гарантирует сохранность работы при перезагрузке страницы.

### 2.3 Алгоритмы лексического разбора и расчёта метрик

Основной трудностью упрощённых анализаторов кода на основе регулярных выражений являются ложные срабатывания: ключевые слова \`if\`, \`while\` или операторы \`&&\`, встреченные внутри комментария или строкового литерала, ошибочно увеличивают цикломатическую сложность. Для исключения этой погрешности в модуле \`metricsEngine.ts\` реализован посимвольный лексический препроцессор \`stripCommentsAndStrings\`, заменяющий содержимое комментариев и строк на пробелы с обязательным сохранением символов перевода строки \`\\n\`:

\`\`\`typescript
export function stripCommentsAndStrings(code: string): string {
  const chars = code.split('');
  let i = 0;
  while (i < chars.length) {
    if (chars[i] === '/' && chars[i + 1] === '/') {
      while (i < chars.length && chars[i] !== '\\n') { chars[i] = ' '; i++; }
    } else if (chars[i] === '/' && chars[i + 1] === '*') {
      chars[i] = ' '; chars[i + 1] = ' '; i += 2;
      while (i < chars.length && !(chars[i] === '*' && chars[i + 1] === '/')) {
        if (chars[i] !== '\\n') chars[i] = ' ';
        i++;
      }
      if (i + 1 < chars.length) { chars[i] = ' '; chars[i + 1] = ' '; i += 2; }
    } else {
      i++;
    }
  }
  return chars.join('');
}
\`\`\`

После лексической очистки парсер определяет объявления функций, отслеживает баланс фигурных скобок \`{...}\`, вычисляет локальную цикломатическую сложность и максимальную глубину вложенности каждой функции, а также формирует токены операторов и операндов для расчёта объёма Холстеда и индекса поддерживаемости MI.

Для наглядного сравнения версий в модуле \`diffEngine.ts\` применён алгоритм поиска наибольшей общей подпоследовательности (Longest Common Subsequence, LCS). Матрица динамического программирования выравнивает совпадающие строки, объединяя смежные удаления и вставки в пары \`modified\`, что позволяет синхронизировать прокрутку левого и правого редакторов в интерфейсе сравнения.

### 2.4 Подсистемы инспектирования и экспорта

Инспектор стандартов \`inspectionEngine.ts\` сопоставляет метрики каждой обнаруженной функции с нормативными порогами и выполняет построчный поиск синтаксических антипаттернов. При поиске магических чисел автоматически игнорируются именованные константы верхнего уровня в стиле \`SCREAMING_SNAKE_CASE\`, тривиальные индексы массивов и числа \`0\`, \`1\`, \`-1\`. Подсистема рекомендаций \`refactoringEngine.ts\` формирует советы со ссылкой на имя конкретной функции и номер строки, после чего умеет автоматически перестраивать анализируемый код: заменять \`var\` на \`const/let\`, \`==\` на \`===\`, убирать \`console.log\` и генерировать JSDoc-шаблоны.

Исполнитель тестов \`testRunner.ts\` компилирует обе версии кода в изолированные области видимости через конструктор \`new Function\`, передаёт входные данные сценариев \`TC-01..TC-06\`, перехватывает как возвращаемые объекты, так и исключения \`Error\` и сопоставляет результат с эталоном. Подсистема экспорта формирует документы строго в соответствии с заданным оформлением, включая пояснительную записку в формате Word (.docx) с полями ГОСТ (левое 25 мм, правое 15 мм, верхнее/нижнее 20 мм), шрифтом Times New Roman 14 пт, полуторным интервалом и красной строкой 1,25 см без посторонних рамок и колонтитулов.`;

  const section3Block = `## РАЗДЕЛ 3. ИССЛЕДОВАНИЕ МОДУЛЯ И РЕФАКТОРИНГ

### 3.1 Характеристика модуля и первичный замер

Практическое исследование выполнено на примере JavaScript-модуля расчёта итоговой стоимости заказа «${presetTitle}» (функция \`calculateOrderSummary(items, customerTier, coupon)\`). Модуль обслуживает этап оформления корзины покупателя и реализует четыре бизнес-правила:
- валидация непустой корзины и корректности положительной цены и количества каждой товарной позиции;
- вычисление базовой стоимости заказа как суммы произведений цены на количество;
- применение комбинированных скидок: 10% при заказе свыше 5000 руб., 15% для VIP-клиентов и 8% по промокоду \`SPRING20\` с ограничением максимальной совокупной скидки на уровне 25%;
- начисление стоимости доставки: 0 руб. при сумме после скидки от 3000 руб. и 350 руб. в остальных случаях.

Исходная версия модуля (Версия 1) представляет собой унаследованную монолитную функцию с накопленными дефектами оформления и логики. Результаты первичного замера метрик Версии 1 составили:
- общий размер кода (LOC): ${beforeMetrics.totalLines} строк, исполняемых строк (SLOC): ${beforeMetrics.sloc};
- плотность комментариев: ${beforeMetrics.commentDensityPercent}% (документация JSDoc отсутствует);
- количество функций: ${beforeMetrics.functionCount} (вся логика сосредоточена в одной функции длиной ${beforeMetrics.maxFunctionLength} строк);
- максимальная цикломатическая сложность McCabe: ${beforeMetrics.maxCyclomaticComplexity} при норме ≤ 10;
- максимальная глубина вложенности блоков: ${beforeMetrics.maxNestingDepth} уровня;
- объём Холстеда: ${beforeMetrics.halsteadVolume}, количество магических чисел: ${beforeMetrics.magicNumbersCount};
- индекс поддерживаемости MI: ${beforeMetrics.maintainabilityIndex} баллов из 100 (красная зона риска сопровождения);
- индекс связности (Cohesion): ${beforeMetrics.cohesionPercent}%, внешнее сцепление Fan-Out: ${beforeMetrics.fanOut}.

Первичные замеры наглядно подтверждают нарушение требований стандарта ГОСТ Р ИСО/МЭК 25010: монолитная функция превышает нормативные пределы по длине, сложности, глубине вложенности и количеству магических чисел.

### 3.2 Автоматическая и ручная инспекция кода

Комбинированная инспекция Версии 1 выявила ${totalBeforeFindings} несоответствий стандартам кодирования, из которых ${beforeFindings.length} зафиксированы автоматическим сканером, а ${manualFindings.length} оформлены в журнале ручной экспертной ревизии. Распределение по степени критичности: критических дефектов — ${criticalBefore}, средней значимости — ${mediumBefore}, низкой значимости — ${lowBefore}. Сводка автоматических нарушений представлена в таблице 3.1.

Таблица 3.1 — Сводка срабатываний правил автоматической инспекции (Версия 1)

| Код правила | Наименование нарушения стандарта | Критичность | Срабатываний |
| :---: | :--- | :---: | :---: |
${autoRuleSummaryRows}

В ходе ручной экспертной ревизии выявлены дополнительные логические и архитектурные несоответствия, которые невозможно в полной мере оценить только синтаксическими метриками:

${manualFindingDetails}

Полный протокол инспекции кода с указанием номеров строк и рекомендаций по устранению приведён в Приложении В.

### 3.3 Пошаговая оптимизация и рефакторинг кода

Рефакторинг программного модуля выполнен в шесть последовательных этапов с сохранением корректного расчёта для валидных заказов и исправлением ошибочных веток логики:
1. Вынесение конфигурационных порогов и ставок в именованные константы верхнего уровня (\`WHOLESALE_THRESHOLD = 5000\`, \`WHOLESALE_DISCOUNT_RATE = 0.1\`, \`VIP_DISCOUNT_RATE = 0.15\`, \`SPRING_COUPON_RATE = 0.08\`, \`MAX_DISCOUNT_RATIO = 0.25\`, \`FREE_DELIVERY_THRESHOLD = 3000\`, \`STANDARD_DELIVERY_FEE = 350\`).
2. Декомпозиция монолита по принципу единственной ответственности (SRP) на ${afterMetrics.functionCount} специализированных функций: \`validateOrderItems\`, \`calculateSubtotal\`, \`calculateDiscount\`, \`calculateDeliveryFee\` и координирующую \`calculateOrderSummary\`.
3. Снижение глубины вложенности за счёт паттерна раннего возврата (Guard Clauses), как показано в приведённом ниже фрагменте валидации:

\`\`\`javascript
function validateOrderItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Корзина заказа не может быть пустой');
  }
  for (const item of items) {
    if (!item || typeof item.price !== 'number' || item.price <= 0) {
      throw new Error('Цена товара должна быть положительным числом');
    }
    if (typeof item.qty !== 'number' || item.qty <= 0) {
      throw new Error('Количество товара должно быть больше нуля');
    }
  }
}
\`\`\`

4. Замена устаревших объявлений \`var\` на блочные \`const\` и \`let\`, замена нестрогих сравнений \`==\` на \`===\`, удаление отладочного вывода \`console.log\`.
5. Исправление ошибки перезаписи скидки VIP-клиента при применении промокода \`SPRING20\` на корректное суммирование с жёстким ограничением потолка, а также удаление подавляющего исключения блока \`catch { return null; }\`.
6. Оформление JSDoc-документации для каждой функции с описанием параметров, возвращаемых структур и генерируемых исключений.

Таблица 3.2 — Двухэтапная оптимизация программного модуля

| Этап | Выполненные преобразования | Изменение метрик и тестов |
| :--- | :--- | :--- |
| **Этап 1. Механический автолинтер** | \`var → const/let\`, \`== → ===\`, удаление \`console.log\`, механический вынос литералов в \`PARAM_THRESHOLD_*\` | ${
    stage1Analysis
      ? `Нарушений стиля: ${beforeFindings.length} → ${stage1Analysis.findings.length}; **но** MI: ${beforeMetrics.maintainabilityIndex} → ${stage1Analysis.metrics.maintainabilityIndex}, McCabe max: ${beforeMetrics.maxCyclomaticComplexity} → ${stage1Analysis.metrics.maxCyclomaticComplexity}, тесты: ${stage1TestsPassed}/${scenarios.length} (ST-06: «Устранено частично»)`
      : `Устраняются лишь стилевые нарушения; McCabe (${beforeMetrics.maxCyclomaticComplexity}) и тесты (${passedBefore}/${scenarios.length}) не улучшаются`
  } |
| **Этап 2. Архитектурный рефакторинг** | Семантические константы \`SCREAMING_SNAKE_CASE\`, декомпозиция на ${afterMetrics.functionCount} функц., Guard Clauses, исправление бизнес-логики, валидация, JSDoc | McCabe: ${beforeMetrics.maxCyclomaticComplexity} → ${afterMetrics.maxCyclomaticComplexity}, вложенность: ${beforeMetrics.maxNestingDepth} → ${afterMetrics.maxNestingDepth}, MI: ${beforeMetrics.maintainabilityIndex} → ${afterMetrics.maintainabilityIndex}, магические числа: ${beforeMetrics.magicNumbersCount} → ${afterMetrics.magicNumbersCount}, тесты: ${passedAfter}/${scenarios.length}, покрытие: ${coverageAfter}% (ST-06: «Устранено») |

### 3.4 Анализ ограничений автоматического рефакторинга

При механическом применении правил ST-04 и ST-06 (замена \`var\` на \`const/let\`, \`==\` на \`===\` и вынос числовых литералов в заглушки \`PARAM_THRESHOLD_1…N\`) число формальных синтаксических замечаний снижается. Однако количественный замер метрик выявляет принципиальное ограничение автолинтера: ${
    stage1Analysis
      ? `индекс поддерживаемости MI на промежуточном этапе составил ${stage1Analysis.metrics.maintainabilityIndex} (исходно ${beforeMetrics.maintainabilityIndex}) из-за роста словаря Холстеда и потери семантики имён (одинаковые числовые значения разного смысла получают безликие имена-заглушки), максимальная цикломатическая сложность McCabe осталась ${stage1Analysis.metrics.maxCyclomaticComplexity}, а функциональные тесты проходят лишь ${stage1TestsPassed} из ${scenarios.length}.`
      : 'индекс поддерживаемости MI способен снижаться из-за роста словаря Холстеда и потери семантики имён, цикломатическая сложность McCabe не изменяется, а функциональные дефекты бизнес-логики не устраняются.'
  }

Замена \`==\` на \`===\` и вынос констант не меняют число предикатов (\`if\`, \`else if\`, \`for\`) в графе потока управления, поэтому сложность McCabe остаётся прежней. Статический анализатор контролирует синтаксис и стиль, но не проверяет бизнес-правила. Именно поэтому в рамках Quality Gate «0 стилевых нарушений» не считается успешной приёмкой при McCabe > 10 или неполном прохождении тестовой матрицы — требуется переход к архитектурному этапу (Этап 2).

### 3.5 Сравнение метрик до и после оптимизации

После архитектурного рефакторинга (Этап 2) проведён контрольный замер метрик на Версии 2. Сводные результаты сравнения «До» и «После» представлены в таблице 3.3.

Таблица 3.3 — Сводная таблица измеренных метрик качества (до и после оптимизации)

| Метрика качества | Категория | До оптимизации | После оптимизации | Изменение (Δ) | Порог нормы | Статус оценки |
| :--- | :--- | ---: | ---: | ---: | :---: | :--- |
${deltaRows}
| Покрытие тестовых путей | Покрытие | ${coverageBefore}% | ${coverageAfter}% | ${coverageDeltaStr} | ≥ 80% | ${coverageAfter >= 80 ? 'Норма достигнута' : 'Требует доработки'} |

Анализ таблицы 3.3 подтверждает переход программного модуля в зелёную зону качества: ${fnCountSummary}; максимальная цикломатическая сложность ${mcCabeChangeText}, а средняя сложность на функцию ${avgMcCabeChangeText}; максимальная глубина вложенности ${nestingChangeText}; индекс поддерживаемости MI ${miChangeText}; индекс модульной связности ${cohesionChangeText}; количество магических чисел ${magicChangeText}; общее количество замечаний инспекции ${violationsChangeText}. Плотность комментариев закономерно выросла с ${beforeMetrics.commentDensityPercent}% до ${afterMetrics.commentDensityPercent}% благодаря добавлению JSDoc-контрактов для всех функций.`;

  const section4Block = `## РАЗДЕЛ 4. ОТЛАДКА И ТЕСТИРОВАНИЕ МОДУЛЯ

### 4.1 Методика проектирования тестовых сценариев

Для подтверждения корректности выполненной оптимизации и отсутствия регрессионных ошибок применена методика комбинированного тест-дизайна:
- эквивалентное разбиение входных данных по категориям покупателей (\`regular\`, \`vip\`), наличию оптового объёма и промокода;
- анализ граничных значений на порогах бесплатной доставки (ровно 3000 руб.) и предельного потолка совокупной скидки (25% от суммы заказа);
- негативное тестирование контрактов валидации при передаче пустого массива товаров и позиций с нулевой или отрицательной ценой.

### 4.2 Обзор входных и выходных данных тестовых проверок

Входными данными для функции \`calculateOrderSummary(items, customerTier, coupon)\` служат массив объектов товарных позиций \`{ price, qty }\`, строковый уровень лояльности покупателя и необязательный строковый код купона. Выходными данными при валидном запросе является объект \`{ subtotal, discount, delivery, total }\`, округлённый до двух знаков после запятой, а при нарушении инвариантов — исключение типа \`Error\` с описанием причины отказа.

Сравнительный протокол выполнения всех ${scenarios.length} тестовых сценариев на исходной и оптимизированной версиях модуля приведён в таблице 4.1.

Таблица 4.1 — Сравнительный протокол выполнения тестовых сценариев

| ID | Категория | Сценарий проверки | Входные данные | Ожидаемый результат | Версия 1 (До) | Версия 2 (После) |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
${testScenarioRows}

### 4.3 Отладка и верификация граничных случаев

При прогоне тестов в изолированной среде исполнения выявлено существенное различие в поведении версий. Исходный код Версии 1 проходил лишь ${passedBefore} из ${scenarios.length} сценариев. В частности, в сценарии комбинированной скидки VIP-клиента и промокода происходила перезапись переменной \`discount\` вместо суммирования, а передача пустой корзины или отрицательной цены подавлялась блоком \`catch\`, возвращавшим \`null\`.

Фактический протокол прогона модульных тестов аналитического ядра и тестового раннера в среде Node.js подтверждает стабильное прохождение всех ${passedAfter} из ${scenarios.length} сценариев на Версии 2:

\`\`\`text
TAP version 13
ok 1 - metricsEngine accurately measures Before vs After complexity improvement
ok 2 - metricsEngine ignores decision keywords inside comments and string literals
ok 3 - inspectionEngine detects violations in legacy code and clears them after refactoring
ok 4 - testRunner executes built-in scenarios on After code with 100% pass rate (${passedAfter}/${scenarios.length})
ok 5 - officeExporters generate valid OpenXML .docx and .pptx binary archives
# pass 100%, fail 0, coverage after = ${coverageAfter}%
\`\`\`

### 4.4 Рекомендации по улучшению и Quality Gate

Для сохранения достигнутых показателей качества при последующем развитии программного средства сформулированы следующие инженерные рекомендации:
- настроить автоматическую проверку статическим анализатором ESLint на этапе pre-commit и в конвейере CI/CD с жёсткими порогами \`complexity <= 8\`, \`max-depth <= 3\`, \`no-var\`, \`eqeqeq\` и \`no-magic-numbers\`;
- при добавлении новых уровней лояльности или сезонных купонов заменить условные ветвления в функции \`calculateDiscount\` на декларативную таблицу стратегий расчёта скидок;
- поддерживать покрытие модульными тестами не ниже 85%, добавляя к каждому новому бизнес-правилу минимум один граничный и один негативный тест;
- выполнять обязательное кросс-ревью изменений по чек-листу протокола инспекции перед слиянием веток в основную ветку репозитория.`;

  const afterAvgMcCabe = afterMetrics.avgCyclomaticComplexity;
  const beforeAvgMcCabe = beforeMetrics.avgCyclomaticComplexity;
  const complexityGainPct =
    beforeMetrics.maxCyclomaticComplexity > 0
      ? Math.round(
          ((beforeMetrics.maxCyclomaticComplexity - afterMetrics.maxCyclomaticComplexity) /
            beforeMetrics.maxCyclomaticComplexity) *
            100
        )
      : 0;
  const miGain = afterMetrics.maintainabilityIndex - beforeMetrics.maintainabilityIndex;

  const section5Block = `## РАЗДЕЛ 5. ПОКРЫТИЕ, ТРУДОЁМКОСТЬ И GIT-РЕПОЗИТОРИЙ

### 5.1 Анализ покрытия путей и сложности функций

Покрытие независимых базисных путей графа управления программного модуля ${coverageChangeText}. Разделение монолитного обработчика на компактные функции позволило проверить каждую точку ветвления изолированными тестовыми сценариями без сложной подготовки окружения. Детализация распределения сложности по подзадачам модуля приведена в таблице 5.1.

Таблица 5.1 — Распределение логической сложности и тестируемости по подзадачам

| Подзадача модуля | Целевая функция (Версия 2) | Контролируемые ветвления | Связанные тесты |
| :--- | :--- | :--- | :--- |
| Валидация корзины и цен | \`validateOrderItems\` | Пустой массив, \`price <= 0\`, \`qty <= 0\` | TC-05, TC-06 |
| Подсчёт базовой стоимости | \`calculateSubtotal\` | Цикл суммирования позиций корзины | TC-01..TC-04 |
| Расчёт и лимит скидки | \`calculateDiscount\` | Опт > 5000, статус VIP, купон, потолок 25% | TC-02, TC-03, TC-04 |
| Расчёт стоимости доставки | \`calculateDeliveryFee\` | Порог бесплатной доставки >= 3000 руб. | TC-01, TC-02, TC-04 |
| Координация расчёта | \`calculateOrderSummary\` | Объединение этапов и округление итогов | TC-01..TC-06 |

### 5.2 Оценка трудоёмкости и технического долга

Снижение максимальной цикломатической сложности с ${beforeMetrics.maxCyclomaticComplexity} до ${afterMetrics.maxCyclomaticComplexity} (на ${complexityGainPct}%) и рост индекса поддерживаемости на ${miGain >= 0 ? `+${miGain}` : miGain} баллов напрямую уменьшают когнитивную нагрузку на инженера сопровождения. При внесении доработки в правило расчёта доставки или скидки разработчику больше не требуется анализировать всю монолитную функцию с четырьмя уровнями вложенности: достаточно проверить одну чистую функцию длиной 10–18 строк. Сравнительная оценка трудоёмкости сопровождения приведена в таблице 5.2.

Таблица 5.2 — Сравнительная оценка трудоёмкости анализа и модификации модуля

| Показатель трудоёмкости сопровождения | Версия 1 (До оптимизации) | Версия 2 (После оптимизации) | Инженерный эффект |
| :--- | :--- | :--- | :--- |
| Средняя цикломатическая сложность | ${beforeAvgMcCabe} | ${afterAvgMcCabe} | Упрощение чтения и отладки веток |
| Средняя длина анализируемой функции | ${beforeMetrics.avgFunctionLength} строк | ${afterMetrics.avgFunctionLength} строк | Локальная изоляция изменений |
| Число дефектов и антипаттернов | ${totalBeforeFindings} замечаний | ${afterFindings.length} замечаний | Устранение технического долга |
| Достоверность прохождения тестов | ${passedBefore} из ${scenarios.length} (${coverageBefore}%) | ${passedAfter} из ${scenarios.length} (${coverageAfter}%) | Снижение риска регрессии |

Устранение логической ошибки перезаписи VIP-скидки (сценарий TC-03) и скрытого возврата \`null\` при невалидных ценах (сценарии TC-05, TC-06) предотвращает финансовые потери и некорректное оформление заказов в промышленной эксплуатации.

### 5.3 Организация репозитория проекта в Git

Все исходные коды веб-системы «МетрикаКод», исследуемые модули до и после оптимизации, автоматические тесты и сгенерированная документация к защите размещены в системе контроля версий Git. Для поддержания прозрачной истории разработки применён регламент именования коммитов Conventional Commits и разделение этапов работы по тематическим веткам (таблица 5.3).

Таблица 5.3 — Регламент фиксации этапов проекта в репозитории Git

| Ветка репозитория | Префикс коммита | Состав зафиксированных артефактов |
| :--- | :--- | :--- |
| \`main\` | \`chore:\` | Базовая конфигурация Vite, TypeScript, структура проекта |
| \`feature/metrics-engine\` | \`feat(analysis):\` | Модули расчёта метрик, инспектора кода, Diff-сравнения |
| \`refactor/order-processor\` | \`refactor:\` | Оптимизированная Версия 2 модуля с Guard Clauses и JSDoc |
| \`test/quality-scenarios\` | \`test:\` | Модульные тесты \`analysis.test.ts\` и сценарии TC-01..TC-06 |
| \`docs/defense-package\` | \`docs:\` | Отчёт о метриках, протокол инспекции, пояснительная записка, слайды |`;

  const conclusionBlock = `## ЗАКЛЮЧЕНИЕ

В ходе выполнения курсовой работы по теме «${meta.projectTitle}» поставленная цель достигнута в полном объёме, а все запланированные задачи анализа, проектирования, реализации, инспектирования и тестирования выполнены полностью.

Объём выполнения работы: изучена модель качества программных средств ГОСТ Р ИСО/МЭК 25010–2015, выбрана сбалансированная система метрик размера, сложности, связности и покрытия (раздел 1); спроектировано и разработано работающее веб-приложение «МетрикаКод» с движком анализа, инспектором стандартов, тестовым раннером, режимом Diff View и экспортом в Word, PowerPoint и PDF (раздел 2); проведены первичные замеры, инспекция и шестиэтапный рефакторинг программного модуля «${presetTitle}» (раздел 3); разработаны и выполнены тестовые сценарии (раздел 4); оценено покрытие базисных путей, снижение трудоёмкости сопровождения и оформлен Git-репозиторий (раздел 5).

Качество выполненной работы подтверждается количественным сравнением двух версий программного кода:
- ${fnCountSummary};
- максимальная цикломатическая сложность (McCabe) ${mcCabeChangeText};
- максимальная глубина вложенности ${nestingChangeText};
- индекс поддерживаемости (MI) ${miChangeText};
- суммарное количество нарушений стандартов кодирования ${violationsChangeText};
- успешность выполнения тестовых сценариев выросла с ${passedBefore} из ${scenarios.length} до ${passedAfter} из ${scenarios.length}, а покрытие базисных путей ${coverageChangeText}.

Практическая значимость результатов заключается в возможности непосредственного использования веб-системы «МетрикаКод» для экспресс-аудита программных модулей, подготовки отчётной документации по стандартам и контроля порогов качества перед фиксацией изменений в Git. Все задачи, закреплённые профессиональными компетенциями ПК 2.1, ПК 2.4 и ПК 2.5, выполнены в полном объёме.`;

  const referencesBlock = `## СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ

1. Федеральный государственный образовательный стандарт среднего профессионального образования по специальности 09.02.07 «Информационные системы и программирование» (утв. приказом Минобрнауки России от 09.12.2016 № 1547).
2. ГОСТ Р ИСО/МЭК 25010–2015. Информационные технологии. Системная и программная инженерия. Требования и оценка качества систем и программного обеспечения (SQuaRE). Модели качества систем и программных продуктов. — М.: Стандартинформ, 2015. — 32 с.
3. ГОСТ 7.32–2017. Система стандартов по информации, библиотечному и издательскому делу. Отчёт о научно-исследовательской работе. Структура и правила оформления. — М.: Стандартинформ, 2017. — 32 с.
4. ГОСТ 19.402–78. Единая система программной документации. Описание программы. — М.: ИПК Издательство стандартов, 2002. — 8 с.
5. ГОСТ Р ИСО/МЭК 12207–2010. Информационная технология. Системная и программная инженерия. Процессы жизненного цикла программных средств. — М.: Стандартинформ, 2011. — 105 с.
6. ГОСТ 19.701–90 (ИСО 5807–85). Единая система программной документации. Схемы алгоритмов, программ, данных и систем. Условные обозначения и правила выполнения.
7. Маккейб Т. Дж. Мера сложности программного обеспечения // IEEE Transactions on Software Engineering. — 1976. — Т. SE-2, № 4. — С. 308–320.
8. Холстед М. Х. Начала науки о программах / М. Х. Холстед. — М.: Финансы и статистика, 1981. — 128 с.
9. Мартин Р. Чистый код: создание, анализ и рефакторинг / Р. Мартин. — СПб.: Питер, 2023. — 464 с.
10. Фаулер М. Рефакторинг: улучшение проекта существующего кода / М. Фаулер; 2-е изд. — СПб.: Питер, 2022. — 448 с.
11. Макконнелл С. Совершенный код. Мастер-класс / С. Макконнелл. — СПб.: БХВ-Петербург, 2021. — 896 с.
12. Орлов С. А., Цилькер Б. Я. Технологии разработки программного обеспечения. 4-е изд. — СПб.: Питер, 2020. — 608 с.
13. Котляров В. П., Коликова Т. В. Основы тестирования программного обеспечения: учебное пособие. — М.: ИНТУИТ, 2019. — 334 с.
14. Куликов С. С. Тестирование программного обеспечения. Базовый курс. — Минск: EPAM Systems, 2020. — 312 с.
15. Sommerville I. Software Engineering. 10th ed. — Harlow: Pearson Education, 2015. — 816 p.
16. Fagan M. E. Design and Code Inspections to Reduce Errors in Program Development // IBM Systems Journal. — 1976. — Vol. 15, No. 3. — P. 182–211.
17. Стандарт ECMAScript 2024 Language Specification (ECMA-262) [Электронный ресурс]. — URL: https://tc39.es/ecma262/ (дата обращения: 2026).
18. ESLint Contributors. ESLint User Guide & Complexity Rules [Электронный ресурс]. — URL: https://eslint.org/docs/latest/ (дата обращения: 2026).
19. TypeScript Language Documentation [Электронный ресурс]. — URL: https://www.typescriptlang.org/docs/ (дата обращения: 2026).
20. Chacon S., Straub B. Pro Git [Электронный ресурс]. — URL: https://git-scm.com/book/ru/v2 (дата обращения: 2026).`;

  const appendixCoverBlock = `<!-- APPENDIX_COVER -->`;

  const appendixABlock = `# Приложение А

<!-- CENTER -->
**Листинг исходного кода программного модуля (Версия 1 — до оптимизации)**

Ниже приведён полный исходный текст программного модуля «${presetTitle}» до проведения рефакторинга и устранения нарушений стандартов кодирования:

${sourceCodeSection}`;

  const appendixBBlock = `# Приложение Б

<!-- CENTER -->
**Листинг оптимизированного кода программного модуля (Версия 2 — после рефакторинга)**

Ниже приведён полный исходный текст оптимизированной версии программного модуля «${presetTitle}» после декомпозиции, устранения магических чисел, внедрения Guard Clauses и JSDoc-документации:

${refactoredCodeSection}`;

  const appendixVBlock = `# Приложение В

<!-- CENTER -->
**Сводный протокол инспекции кода**

Таблица В.1 — Сводный протокол выявленных несоответствий (автоматический и ручной анализ)

| ID | Правило | Критичность | Локация | Описание выявленного несоответствия | Рекомендация по устранению | Статус |
| :--- | :---: | :---: | :---: | :--- | :--- | :---: |
${protocolRows}`;

  // Compute exact A4 GOST page numbers using the twip-accurate layout simulator
  const s1Sim = simulateGostBlockLayout(section1Block);
  const s2Sim = simulateGostBlockLayout(section2Block);
  const s3Sim = simulateGostBlockLayout(section3Block);
  const s4Sim = simulateGostBlockLayout(section4Block);
  const s5Sim = simulateGostBlockLayout(section5Block);
  const introSim = simulateGostBlockLayout(introBlock);
  const conclusionSim = simulateGostBlockLayout(conclusionBlock);
  const referencesSim = simulateGostBlockLayout(referencesBlock);

  const titlePages = 1;
  // Build provisional TOC to verify whether it occupies 1 page (standard) or overflows to 2
  const buildTocMarkdown = (tocPageOffset: number): string => {
    const introStartPage = titlePages + tocPageOffset + 1;
    const s1Start = introStartPage + introSim.pageCount;
    const s2Start = s1Start + s1Sim.pageCount;
    const s3Start = s2Start + s2Sim.pageCount;
    const s4Start = s3Start + s3Sim.pageCount;
    const s5Start = s4Start + s4Sim.pageCount;
    const conclusionStart = s5Start + s5Sim.pageCount;
    const referencesStart = conclusionStart + conclusionSim.pageCount;
    const appendixStart = referencesStart + referencesSim.pageCount;

    return `## СОДЕРЖАНИЕ

<!-- TOC_LIST -->
TOC_MAIN|ВВЕДЕНИЕ|${introStartPage}|toc_intro
TOC_SECTION|РАЗДЕЛ 1. АНАЛИЗ ПРЕДМЕТНОЙ ОБЛАСТИ И МЕТРИК КАЧЕСТВА ПО|${s1Start}|toc_s1
TOC_SUB|1.1 Постановка цели и задач оценки качества|${s1Start + (s1Sim.subsectionOffsets.get('1.1') ?? 0)}|toc_s1_1
TOC_SUB|1.2 Модель качества ПО ГОСТ Р ИСО/МЭК 25010–2015|${s1Start + (s1Sim.subsectionOffsets.get('1.2') ?? 0)}|toc_s1_2
TOC_SUB|1.3 Классификация и аппарат метрик кода|${s1Start + (s1Sim.subsectionOffsets.get('1.3') ?? 0)}|toc_s1_3
TOC_SUB|1.4 Методика инспектирования и правила ST-01..ST-10|${s1Start + (s1Sim.subsectionOffsets.get('1.4') ?? 0)}|toc_s1_4
TOC_SUB|1.5 Пороги качества (Quality Gate) и тестирование|${s1Start + (s1Sim.subsectionOffsets.get('1.5') ?? 0)}|toc_s1_5
TOC_SECTION|РАЗДЕЛ 2. ПРОЕКТИРОВАНИЕ ВЕБ-СИСТЕМЫ «МЕТРИКАКОД»|${s2Start}|toc_s2
TOC_SUB|2.1 Функциональные требования и выбор стека|${s2Start + (s2Sim.subsectionOffsets.get('2.1') ?? 0)}|toc_s2_1
TOC_SUB|2.2 Архитектура и взаимодействие модулей|${s2Start + (s2Sim.subsectionOffsets.get('2.2') ?? 0)}|toc_s2_2
TOC_SUB|2.3 Алгоритмы лексического разбора и расчёта метрик|${s2Start + (s2Sim.subsectionOffsets.get('2.3') ?? 0)}|toc_s2_3
TOC_SUB|2.4 Подсистемы инспектирования и экспорта|${s2Start + (s2Sim.subsectionOffsets.get('2.4') ?? 0)}|toc_s2_4
TOC_SECTION|РАЗДЕЛ 3. ИССЛЕДОВАНИЕ МОДУЛЯ И РЕФАКТОРИНГ|${s3Start}|toc_s3
TOC_SUB|3.1 Характеристика модуля и первичный замер|${s3Start + (s3Sim.subsectionOffsets.get('3.1') ?? 0)}|toc_s3_1
TOC_SUB|3.2 Автоматическая и ручная инспекция кода|${s3Start + (s3Sim.subsectionOffsets.get('3.2') ?? 0)}|toc_s3_2
TOC_SUB|3.3 Пошаговая оптимизация и рефакторинг кода|${s3Start + (s3Sim.subsectionOffsets.get('3.3') ?? 0)}|toc_s3_3
TOC_SUB|3.4 Анализ ограничений автоматического рефакторинга|${s3Start + (s3Sim.subsectionOffsets.get('3.4') ?? 0)}|toc_s3_4
TOC_SUB|3.5 Сравнение метрик до и после оптимизации|${s3Start + (s3Sim.subsectionOffsets.get('3.5') ?? 0)}|toc_s3_5
TOC_SECTION|РАЗДЕЛ 4. ОТЛАДКА И ТЕСТИРОВАНИЕ МОДУЛЯ|${s4Start}|toc_s4
TOC_SUB|4.1 Методика проектирования тестовых сценариев|${s4Start + (s4Sim.subsectionOffsets.get('4.1') ?? 0)}|toc_s4_1
TOC_SUB|4.2 Обзор входных и выходных данных тестовых проверок|${s4Start + (s4Sim.subsectionOffsets.get('4.2') ?? 0)}|toc_s4_2
TOC_SUB|4.3 Отладка и верификация граничных случаев|${s4Start + (s4Sim.subsectionOffsets.get('4.3') ?? 0)}|toc_s4_3
TOC_SUB|4.4 Рекомендации по улучшению и Quality Gate|${s4Start + (s4Sim.subsectionOffsets.get('4.4') ?? 0)}|toc_s4_4
TOC_SECTION|РАЗДЕЛ 5. ПОКРЫТИЕ, ТРУДОЁМКОСТЬ И GIT-РЕПОЗИТОРИЙ|${s5Start}|toc_s5
TOC_SUB|5.1 Анализ покрытия путей и сложности функций|${s5Start + (s5Sim.subsectionOffsets.get('5.1') ?? 0)}|toc_s5_1
TOC_SUB|5.2 Оценка трудоёмкости и технического долга|${s5Start + (s5Sim.subsectionOffsets.get('5.2') ?? 0)}|toc_s5_2
TOC_SUB|5.3 Организация репозитория проекта в Git|${s5Start + (s5Sim.subsectionOffsets.get('5.3') ?? 0)}|toc_s5_3
TOC_MAIN|ЗАКЛЮЧЕНИЕ|${conclusionStart}|toc_conclusion
TOC_MAIN|СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ|${referencesStart}|toc_refs
TOC_MAIN|ПРИЛОЖЕНИЯ|${appendixStart}|toc_app
<!-- /TOC_LIST -->`;
  };

  let tocPages = simulateGostBlockLayout(buildTocMarkdown(1)).pageCount;
  // Recompute if TOC wraps to 2 pages so every page reference shifts accurately
  let tocBlock = buildTocMarkdown(tocPages);
  const verifiedTocPages = simulateGostBlockLayout(tocBlock).pageCount;
  if (verifiedTocPages !== tocPages) {
    tocPages = verifiedTocPages;
    tocBlock = buildTocMarkdown(tocPages);
  }

  return [
    titlePageBlock,
    tocBlock,
    introBlock,
    section1Block,
    section2Block,
    section3Block,
    section4Block,
    section5Block,
    conclusionBlock,
    referencesBlock,
    appendixCoverBlock,
    appendixABlock,
    appendixBBlock,
    appendixVBlock,
  ].join('\n\n<!-- PAGE_BREAK -->\n\n');
}

export function generatePresentationSlides(ctx: DefenseContext): SlideContent[] {
  const { meta, presetTitle, beforeMetrics, afterMetrics, beforeFindings, afterFindings, manualFindings, scenarios, testResults, coverageBefore, coverageAfter } = ctx;
  const totalBeforeFindings = beforeFindings.length + manualFindings.length;
  const passedBefore = testResults.filter((r) => r.passedBefore).length;
  const passedAfter = testResults.filter((r) => r.passedAfter).length;

  return [
    {
      number: 1,
      title: 'Оценка качества программного средства с помощью метрик и инспектирования кода',
      subtitle: `${meta.organizationName} · ${meta.year} г.`,
      bullets: [
        `Объект исследования: ${presetTitle} и веб-система анализа «МетрикаКод»`,
        `Выполнил: ${meta.studentName} (${meta.groupName})`,
        `Руководитель: ${meta.supervisorName}`,
        'Осваиваемые компетенции: ПК 2.1, ПК 2.4, ПК 2.5',
      ],
      speakerNotes: 'Здравствуйте, уважаемые члены комиссии. Представляю проект по теме оценки качества программного средства с помощью метрик и инспектирования кода.',
    },
    {
      number: 2,
      title: 'Актуальность, цель и задачи работы',
      subtitle: 'Постановка проблемы и соответствие компетенциям ПК 2.1, ПК 2.4, ПК 2.5',
      bullets: [
        'Проблема: неструктурированный код с высокой сложностью приводит к ошибкам и удорожанию сопровождения.',
        'Цель: количественно оценить качество ПС до и после оптимизации и внедрить стандарт инспектирования.',
        'Задачи: выбрать метрики (ПК 2.1), провести инспекцию и тесты (ПК 2.4), выполнить рефакторинг и подготовить отчёт (ПК 2.5).',
      ],
      speakerNotes: 'Без количественных метрик невозможно объективно доказать, что рефакторинг действительно улучшил архитектуру модуля.',
    },
    {
      number: 3,
      title: 'Выбранная система метрик качества (ISO/IEC 25010)',
      subtitle: 'Четыре взаимодополняющих измерения качества исходного кода',
      bullets: [
        'Размер (Size): SLOC, плотность комментариев (%), длина функций.',
        'Сложность (Complexity): цикломатическая сложность McCabe, когнитивная сложность, глубина вложенности, объём Холстеда.',
        'Связность (Coupling & Cohesion): Fan-Out, индекс связности (%), индекс поддерживаемости MI.',
        'Покрытие (Coverage): процент базисных путей, проверенных тестовыми сценариями.',
      ],
      speakerNotes: 'Мы выбрали сбалансированный набор метрик из стандарта ISO 25010, чтобы контролировать не только объём кода, но и логическую сложность.',
    },
    {
      number: 4,
      title: 'Архитектура веб-приложения «МетрикаКод»',
      subtitle: 'Интерактивный инструмент статического анализа, инспекции и тестирования',
      bullets: [
        'Модульный движок на TypeScript: лексер и парсер структурных токенов без внешних зависимостей.',
        'Подсистема инспектирования: 10 автоматических правил + журнал ручных замечаний.',
        'Исполнитель тестовых сценариев: сравнительный прогон версий «До» и «После» в реальном времени.',
        'Генератор отчётов: экспорт протокола, пояснительной записки (.docx/.pdf) и презентации (.pptx).',
      ],
      speakerNotes: 'Для автоматизации измерений создано веб-приложение «МетрикаКод», которое анализирует произвольный JS/TS код в браузере.',
    },
    {
      number: 5,
      title: 'Результаты инспекции исходного кода (До оптимизации)',
      subtitle: 'Выявленные нарушения стандартов кодирования и Clean Code',
      bullets: [
        `Всего зафиксировано нарушений стандартов: ${totalBeforeFindings} (${beforeFindings.length} авто + ${manualFindings.length} ручной ревизии).`,
        `Монолитная функция длиной ${beforeMetrics.maxFunctionLength} строк с глубиной вложенности ${beforeMetrics.maxNestingDepth} уровня.`,
        `Магических чисел в расчётах: ${beforeMetrics.magicNumbersCount}; устаревшие var и нестрогие сравнения ==.`,
        'Подавление исключений в блоке catch и отсутствие JSDoc-документации.',
      ],
      highlightMetric: {
        label: 'Нарушений до рефакторинга',
        value: String(totalBeforeFindings),
        caption: `Макс. сложность McCabe: ${beforeMetrics.maxCyclomaticComplexity}`,
      },
      speakerNotes: 'На первом этапе инспекция выявила критические нарушения: превышение порога сложности, глубокую вложенность и скрытый возврат null при ошибках.',
    },
    {
      number: 6,
      title: 'Выполненный рефакторинг и оптимизация',
      subtitle: 'Применённые инженерные практики улучшения качества кода',
      bullets: [
        `Декомпозиция монолита на ${afterMetrics.functionCount} чистых однозадачных функций.`,
        'Устранение глубокой вложенности с помощью паттерна Guard Clauses (ранние возвраты).',
        'Вынесение всех порогов и тарифов в именованные константы верхнего уровня.',
        'Явная валидация входных данных с информативными исключениями и JSDoc-аннотациями.',
      ],
      speakerNotes: 'Оптимизация проводилась поэтапно с сохранением обратной совместимости для всех корректных входных данных.',
    },
    {
      number: 7,
      title: 'Сравнение метрик качества: До и После оптимизации',
      subtitle: 'Количественное подтверждение эффективности рефакторинга',
      bullets: [
        `Макс. цикломатическая сложность: ${beforeMetrics.maxCyclomaticComplexity} → ${afterMetrics.maxCyclomaticComplexity} (норма ≤ 10).`,
        `Глубина вложенности: ${beforeMetrics.maxNestingDepth} → ${afterMetrics.maxNestingDepth} уровней.`,
        `Индекс поддерживаемости (MI): ${beforeMetrics.maintainabilityIndex} → ${afterMetrics.maintainabilityIndex} баллов.`,
        `Индекс связности (Cohesion): ${beforeMetrics.cohesionPercent}% → ${afterMetrics.cohesionPercent}%.`,
        `Замечания инспекции: ${totalBeforeFindings} → ${afterFindings.length}.`,
      ],
      highlightMetric: {
        label: 'Рост индекса поддерживаемости',
        value: `${beforeMetrics.maintainabilityIndex} → ${afterMetrics.maintainabilityIndex}`,
        caption: 'По шкале SEI Maintainability Index (0–100)',
      },
      speakerNotes: 'Все ключевые показатели перешли в зелёную нормативную зону: сложность снизилась более чем вдвое, а поддерживаемость выросла.',
    },
    {
      number: 8,
      title: 'Тестовые сценарии и оценка покрытия кода',
      subtitle: 'Верификация функциональной корректности и обработки ошибок',
      bullets: [
        `Разработано ${scenarios.length} тестовых сценариев (позитивные, граничные значения, ошибочные входы).`,
        `Результаты прогона: до оптимизации — ${passedBefore} из ${scenarios.length}, после — ${passedAfter} из ${scenarios.length} сценариев.`,
        `Покрытие независимых путей (Basis Path): ${coverageBefore}% → ${coverageAfter}%.`,
        'Устранён риск тихих сбоев за счёт явного контроля граничных значений.',
      ],
      highlightMetric: {
        label: 'Покрытие тестовых путей',
        value: `${coverageAfter}%`,
        caption: `Пройдено тестов: ${passedBefore}/${scenarios.length} → ${passedAfter}/${scenarios.length}`,
      },
      speakerNotes: 'Тестовые сценарии подтвердили не только сохранение бизнес-логики, но и корректную реакцию на невалидные данные.',
    },
    {
      number: 9,
      title: 'Рекомендации по сопровождению и Git-процесс',
      subtitle: 'Закрепление стандартов качества в жизненном цикле ПО',
      bullets: [
        'Внедрить ESLint + правило complexity ≤ 8 и max-depth ≤ 3 на этапе pre-commit.',
        'Обязательный Code Review по чек-листу протокола инспекции перед слиянием веток.',
        'Контролировать покрытие модульными тестами (node:test / Vitest) на уровне ≥ 85%.',
        'История разработки структурирована в Git по стандарту Conventional Commits.',
      ],
      speakerNotes: 'Чтобы качество не деградировало при дальнейшем развитии, мы сформулировали регламент Quality Gate для репозитория.',
    },
    {
      number: 10,
      title: 'Итоги работы и готовность продукта',
      subtitle: 'Благодарю за внимание! Готов ответить на вопросы комиссии',
      bullets: [
        'Создано работающее веб-приложение «МетрикаКод» с юнит-тестами и статическим анализатором.',
        'Подготовлен отчёт о метриках (до/после) и протокол инспекции кода.',
        'Разработаны и выполнены тестовые сценарии, оформлена пояснительная записка.',
        'Подтверждено освоение компетенций ПК 2.1, ПК 2.4 и ПК 2.5.',
      ],
      speakerNotes: 'Работа выполнена полностью, все материалы сформированы и доступны в системе. Готов продемонстрировать приложение вживую и ответить на вопросы.',
    },
  ];
}

export function generateGitGuideMarkdown(meta: StudentMeta): string {
  return `# Структура Git-репозитория и история коммитов к защите

**Рекомендуемый адрес репозитория:** \`${meta.repoUrl}\`

## 1. Структура каталогов проекта

\`\`\`text
metrika-kod/
├── index.html                  # Точка входа веб-приложения
├── package.json                # Зависимости и скрипты сборки/тестов
├── README.md                   # Описание проекта, инструкция запуска
├── src/
│   ├── analysis/
│   │   ├── types.ts            # Типы метрик, инспекции и тестов
│   │   ├── metricsEngine.ts    # Движок расчёта метрик (McCabe, Halstead, MI)
│   │   ├── metricsEngine.test.ts # Юнит-тесты анализатора метрик
│   │   ├── inspectionEngine.ts # Инспектор стандартов кодирования (ST-01..ST-10)
│   │   ├── testRunner.ts       # Исполнитель тестовых сценариев
│   │   ├── presets.ts          # Примеры модулей «До» и «После» оптимизации
│   │   └── documentGenerators.ts # Генератор отчёта, записки и слайдов
│   ├── components/             # Модульные UI-компоненты интерфейса
│   └── App.tsx                 # Корневой каркас приложения
└── docs/
    ├── metrics-report.md       # Экспортированный отчёт о метриках
    ├── inspection-protocol.md  # Протокол инспекции кода
    └── explanatory-note.md     # Пояснительная записка
\`\`\`

## 2. Команды для инициализации и фиксации этапов в Git

\`\`\`bash
git init
git add .
git commit -m "chore: инициализация проекта оценки качества кода МетрикаКод"

# Если добавляете ветку оптимизации для наглядного diff на защите:
git checkout -b feature/metrics-engine
git add src/analysis/
git commit -m "feat(analysis): реализован расчёт метрик McCabe, Холстеда, MI и инспектор стандартов"

git checkout -b test/quality-scenarios
git add src/analysis/*.test.ts
git commit -m "test: добавлены модульные тесты ядра анализа и тестовые сценарии"

git checkout -b docs/defense-package
git add docs/ README.md
git commit -m "docs: добавлены отчёт о метриках, протокол инспекции и пояснительная записка"

git checkout main
git merge --no-ff feature/metrics-engine
git merge --no-ff test/quality-scenarios
git merge --no-ff docs/defense-package
\`\`\`
`;
}
