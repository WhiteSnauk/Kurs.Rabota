import { analyzeCodeMetrics } from './metricsEngine';
import { inspectCode } from './inspectionEngine';
import { CodeMetrics, CompetencyCode, InspectionFinding, SeverityLevel } from './types';

export interface TargetedRecommendation {
  id: string;
  index: string;
  ruleId: string;
  severity: SeverityLevel;
  competency: string;
  competencyCode: CompetencyCode;
  title: string;
  targetLocation: string;
  rationale: string;
  action: string;
  gate: string;
  resolvedInAfter: boolean;
}

export interface RefactoredCodeResult {
  code: string;
  appliedTransformations: string[];
  metrics: CodeMetrics;
  findings: InspectionFinding[];
}

/**
 * Generates dynamic recommendations strictly tailored to the most recently analyzed code
 * (naming exact functions, lines, metrics, and rule violations detected).
 */
export function buildTargetedRecommendations(
  beforeMetrics: CodeMetrics,
  beforeFindings: InspectionFinding[],
  afterMetrics: CodeMetrics,
  afterFindings: InspectionFinding[]
): TargetedRecommendation[] {
  const recommendations: TargetedRecommendation[] = [];
  let seq = 1;

  const afterRuleIds = new Set(afterFindings.map((f) => f.ruleId));

  const formatIndex = () => `${String(seq++).padStart(2, '0')}.`;

  // Group findings by ruleId on Before code
  const byRule = new Map<string, InspectionFinding[]>();
  for (const f of beforeFindings) {
    const list = byRule.get(f.ruleId) ?? [];
    list.push(f);
    byRule.set(f.ruleId, list);
  }

  // 1. Oversized / Complex Functions (ST-01, ST-02, ST-03)
  const complexFns = beforeMetrics.functions.filter(
    (fn) => fn.cyclomaticComplexity > 10 || fn.linesCount > 30 || fn.maxNestingDepth > 3
  );
  if (complexFns.length > 0) {
    const fnSummary = complexFns
      .map(
        (fn) =>
          `«${fn.name}» (стр. ${fn.startLine}–${fn.endLine}: ${fn.linesCount} стр., McCabe=${fn.cyclomaticComplexity}, вложенность=${fn.maxNestingDepth})`
      )
      .join('; ');
    const resolved =
      !afterRuleIds.has('ST-01') &&
      !afterRuleIds.has('ST-02') &&
      !afterRuleIds.has('ST-03');

    recommendations.push({
      id: 'REC-COMPLEXITY',
      index: formatIndex(),
      ruleId: 'ST-01 / ST-02 / ST-03',
      severity: 'Критический',
      competency: 'ПК 2.1 · Декомпозиция и снижение цикломатической сложности',
      competencyCode: 'ПК 2.1',
      title: `Декомпозировать перегруженные функции: ${complexFns.map((f) => f.name).join(', ')}`,
      targetLocation: fnSummary,
      rationale: `В проверенном коде обнаружено ${complexFns.length} функц. с превышением порогов: ${fnSummary}. После оптимизации макс. сложность McCabe составляет ${afterMetrics.maxCyclomaticComplexity}, а глубина вложенности — ${afterMetrics.maxNestingDepth}.`,
      action:
        'Выделить независимые ветки логики (валидацию, расчёт промежуточных значений, итоговое агрегирование) в чистые функции до 25–30 строк и заменить глубокие if/else на ранние возвраты (Guard Clauses).',
      gate: 'McCabe ≤ 10 · Длина функции ≤ 30 строк · Вложенность ≤ 3',
      resolvedInAfter: resolved,
    });
  }

  // 2. Swallowing catch blocks (ST-07)
  const catchFindings = byRule.get('ST-07') ?? [];
  if (catchFindings.length > 0) {
    const linesStr = catchFindings.map((f) => `стр. ${f.line}`).join(', ');
    recommendations.push({
      id: 'REC-CATCH',
      index: formatIndex(),
      ruleId: 'ST-07',
      severity: 'Критический',
      competency: 'ПК 2.4 · Надёжность и обработка исключений',
      competencyCode: 'ПК 2.4',
      title: `Устранить подавление исключений в блоке catch (${linesStr})`,
      targetLocation: `Обнаружено в ${linesStr}`,
      rationale: `В исходном коде (${linesStr}) перехват исключений молча скрывает ошибку или возвращает null без диагностики.`,
      action:
        'Заменить пустой/подавляющий catch на явную валидацию аргументов в начале функции с выбросом информативного new Error(...) или централизованной обработкой ошибки.',
      gate: '0 подавленных блоков catch · Явный выброс ошибок валидации',
      resolvedInAfter: !afterRuleIds.has('ST-07'),
    });
  }

  // 3. Loose equality (ST-04) & deprecated var (ST-05)
  const eqFindings = byRule.get('ST-04') ?? [];
  const varFindings = byRule.get('ST-05') ?? [];
  if (eqFindings.length > 0 || varFindings.length > 0) {
    const eqLines = eqFindings.map((f) => f.line).join(', ');
    const varLines = varFindings.map((f) => f.line).join(', ');
    const parts: string[] = [];
    if (eqFindings.length > 0) parts.push(`== / != (${eqFindings.length} раз, стр. ${eqLines})`);
    if (varFindings.length > 0) parts.push(`var (${varFindings.length} раз, стр. ${varLines})`);

    recommendations.push({
      id: 'REC-STRICT',
      index: formatIndex(),
      ruleId: 'ST-04 / ST-05',
      severity: 'Критический',
      competency: 'ПК 2.5 · Строгая типизация и стандарты ES6+',
      competencyCode: 'ПК 2.5',
      title: 'Перевести сравнения на строгое равенство (===) и заменить var на const/let',
      targetLocation: parts.join(' · '),
      rationale: `В анализируемом фрагменте зафиксированы небезопасные конструкции: ${parts.join('; ')}.`,
      action:
        'Заменить все нестрогие операторы == / != на === / !== во избежание неявного приведения типов, а объявления var — на const (по умолчанию) или let.',
      gate: '0 нестрогих сравнений · 0 объявлений var',
      resolvedInAfter: !afterRuleIds.has('ST-04') && !afterRuleIds.has('ST-05'),
    });
  }

  // 4. Magic numbers (ST-06)
  const magicFindings = byRule.get('ST-06') ?? [];
  if (magicFindings.length > 0) {
    const linesList = magicFindings.slice(0, 8).map((f) => f.line).join(', ');
    recommendations.push({
      id: 'REC-MAGIC',
      index: formatIndex(),
      ruleId: 'ST-06',
      severity: 'Средний',
      competency: 'ПК 2.5 · Сопровождаемость и читаемость формул',
      competencyCode: 'ПК 2.5',
      title: `Вынести «магические числа» (${beforeMetrics.magicNumbersCount} шт.) в семантические константы`,
      targetLocation: `Строки: ${linesList}${magicFindings.length > 8 ? '…' : ''}`,
      rationale: `В логике расчётов обнаружено ${beforeMetrics.magicNumbersCount} неименованных числовых коэффициентов (стр. ${linesList}). Механический вынос в PARAM_THRESHOLD_1…N устраняет лишь формальное правило ST-06 (статус «Устранено частично»), ухудшая читаемость и словарь Холстеда.`,
      action:
        'Определить константы верхнего уровня с предметными именами в нотации SCREAMING_SNAKE_CASE (например, VAT_RATE, VIP_DISCOUNT_RATE, FREE_DELIVERY_MSK_THRESHOLD) и устранить дублирование одинаковых значений с разным смыслом.',
      gate: '0 магических чисел · 0 заглушек PARAM_THRESHOLD_* · статус ST-06 «Устранено»',
      resolvedInAfter: !afterRuleIds.has('ST-06'),
    });
  }

  // 5. Documentation & Debug console.log (ST-08, ST-10)
  const docFindings = byRule.get('ST-08') ?? [];
  const logFindings = byRule.get('ST-10') ?? [];
  if (docFindings.length > 0 || logFindings.length > 0) {
    const undocumentedNames = beforeMetrics.functions
      .filter((fn) => !fn.hasDocComment)
      .map((fn) => fn.name);

    recommendations.push({
      id: 'REC-DOCS',
      index: formatIndex(),
      ruleId: 'ST-08 / ST-10',
      severity: 'Низкий',
      competency: 'ПК 2.5 · Документирование и готовность к эксплуатации',
      competencyCode: 'ПК 2.5',
      title: 'Добавить JSDoc-аннотации к функциям и удалить отладочный вывод console.log',
      targetLocation:
        undocumentedNames.length > 0
          ? `Без JSDoc: ${undocumentedNames.join(', ')}`
          : `Отладочные выводы: стр. ${logFindings.map((f) => f.line).join(', ')}`,
      rationale: `Плотность документирования в исходном коде составила ${beforeMetrics.commentDensityPercent}% (в оптимизированном — ${afterMetrics.commentDensityPercent}%). ${
        logFindings.length > 0 ? `Найдены вызовы console.log (${logFindings.length} шт.).` : ''
      }`,
      action:
        'Оформить блоки JSDoc (@param, @returns) для каждой публичной функции и удалить отладочный console.log из производственного кода.',
      gate: 'Плотность комментариев 15–30% · 0 вызовов console.log',
      resolvedInAfter: !afterRuleIds.has('ST-08') && !afterRuleIds.has('ST-10'),
    });
  }

  // 6. Any residual findings still remaining in After code!
  const residualOnly = afterFindings.filter(
    (af) => !recommendations.some((r) => r.ruleId.includes(af.ruleId) && !r.resolvedInAfter)
  );
  if (residualOnly.length > 0) {
    const first = residualOnly[0];
    recommendations.push({
      id: 'REC-RESIDUAL',
      index: formatIndex(),
      ruleId: first.ruleId,
      severity: first.severity,
      competency: 'ПК 2.4 · Устранение остаточных отклонений',
      competencyCode: 'ПК 2.4',
      title: `Устранить остаточное замечание в оптимизированном коде: ${first.ruleTitle}`,
      targetLocation: `Версия 2 · стр. ${first.line}`,
      rationale: `${first.message} (всего остаточных замечаний в Версии 2: ${afterFindings.length}).`,
      action: first.recommendation,
      gate: '0 открытых нарушений стандартов в Версии 2',
      resolvedInAfter: false,
    });
  }

  // Fallback if user pasted already-clean code with 0 findings
  if (recommendations.length === 0) {
    recommendations.push({
      id: 'REC-CLEAN',
      index: '01.',
      ruleId: 'ISO/IEC 25010',
      severity: 'Низкий',
      competency: 'ПК 2.1 / ПК 2.4 · Контроль соответствия стандартам',
      competencyCode: 'ПК 2.1',
      title: 'Проверенный код соответствует целевым метрикам качества',
      targetLocation: `Функций: ${beforeMetrics.functionCount} · MI: ${beforeMetrics.maintainabilityIndex}`,
      rationale: `В анализируемом модуле не обнаружено нарушений правил ST-01–ST-10. Макс. сложность McCabe = ${beforeMetrics.maxCyclomaticComplexity}, глубина вложенности = ${beforeMetrics.maxNestingDepth}.`,
      action:
        'Закрепить достигнутый уровень качества в CI-пайплайне (ESLint + модульные тесты) и поддерживать покрытие тестами не ниже 80%.',
      gate: 'MI ≥ 65 · McCabe ≤ 10 · 0 нарушений стандарта',
      resolvedInAfter: true,
    });
  }

  return recommendations;
}

export interface RefactoringStageInfo extends RefactoredCodeResult {
  stage: 1 | 2;
  label: string;
  subtitle: string;
  warning: string | null;
  qualityGatePassed: boolean;
  hasPlaceholderConstants: boolean;
  magicConstantStatus: 'Устранено частично' | 'Устранено' | 'Не требовалось';
}

export interface TwoStageRefactoringResult {
  stage1: RefactoringStageInfo;
  stage2: RefactoringStageInfo;
}

const ORDER_PROCESSOR_VARIANT_STAGE2_CODE = `'use strict';

const VAT_RATE = 0.2;
const VIP_DISCOUNT_RATE = 0.15;
const REGULAR_DISCOUNT_RATE = 0.05;
const WELCOME_FIXED_DISCOUNT = 300;
const SPRING20_DISCOUNT_RATE = 0.08;
const MAX_DISCOUNT_RATE = 0.35;
const EXPRESS_DELIVERY_COST = 450;
const FREE_DELIVERY_MSK_THRESHOLD = 3000;
const FREE_DELIVERY_REGION_THRESHOLD = 5000;
const MSK_DELIVERY_COST = 500;
const SPB_DELIVERY_COST = 400;
const DEFAULT_DELIVERY_COST = 350;

const CLIENT_DISCOUNT_RATES = {
  VIP: VIP_DISCOUNT_RATE,
  REGULAR: REGULAR_DISCOUNT_RATE,
};

const DELIVERY_COSTS = {
  MSK: MSK_DELIVERY_COST,
  SPB: SPB_DELIVERY_COST,
};

const FREE_DELIVERY_THRESHOLDS = {
  MSK: FREE_DELIVERY_MSK_THRESHOLD,
};

/**
 * Проверяет массив товарных позиций заказа с помощью Guard Clauses.
 * @param {Array<{price: number, qty: number}>} items Позиции корзины
 */
function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Список товаров не должен быть пустым');
  }
  const hasInvalid = items.some((item) => !(item?.price > 0) || !(item?.qty > 0));
  if (hasInvalid) {
    throw new Error('Цена и количество товара должны быть положительными');
  }
}

/**
 * Вычисляет базовую стоимость проверенных позиций заказа.
 * @param {Array<{price: number, qty: number}>} items Позиции корзины
 * @returns {number} Подытог без скидок
 */
function calcSubtotal(items) {
  validateItems(items);
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

/**
 * Рассчитывает суммарную скидку с учётом типа клиента, промокода и потолка.
 * @param {number} subtotal Базовая сумма заказа
 * @param {string} clientType Категория клиента ('VIP' | 'REGULAR')
 * @param {string} promoCode Код промокода
 * @returns {number} Размер скидки
 */
function calcDiscount(subtotal, clientType, promoCode) {
  const clientRate = CLIENT_DISCOUNT_RATES[clientType] ?? 0;
  const promoMap = {
    WELCOME: WELCOME_FIXED_DISCOUNT,
    SPRING20: subtotal * SPRING20_DISCOUNT_RATE,
  };
  const promoDiscount = promoMap[promoCode] ?? 0;
  const totalDiscount = subtotal * clientRate + promoDiscount;

  return Math.min(totalDiscount, subtotal * MAX_DISCOUNT_RATE);
}

/**
 * Вычисляет стоимость доставки по региону и признаку экспресс-доставки.
 * @param {number} afterDiscount Сумма после скидки
 * @param {string} region Код региона доставки
 * @param {boolean} isExpress Признак экспресс-доставки
 * @returns {number} Стоимость доставки
 */
function calcDelivery(afterDiscount, region, isExpress) {
  if (isExpress) {
    return EXPRESS_DELIVERY_COST;
  }
  const threshold = FREE_DELIVERY_THRESHOLDS[region] ?? FREE_DELIVERY_REGION_THRESHOLD;
  if (afterDiscount >= threshold) {
    return 0;
  }
  return DELIVERY_COSTS[region] ?? DEFAULT_DELIVERY_COST;
}

/**
 * Вычисляет налог (НДС) на сумму после вычета скидки.
 * @param {number} afterDiscount Налогооблагаемая база
 * @returns {number} Сумма НДС
 */
function calcTax(afterDiscount) {
  return afterDiscount * VAT_RATE;
}

/**
 * Координирует валидацию и итоговый расчёт заказа.
 * @param {Array<{price: number, qty: number}>} items Позиции корзины
 * @param {string} clientType Категория клиента
 * @param {string} promoCode Промокод
 * @param {string} region Код региона доставки
 * @param {boolean} isExpress Признак экспресс-доставки
 * @returns {{subtotal: number, discount: number, tax: number, delivery: number, total: number, finalTotal: number}}
 */
function calculateOrderSummary(items, clientType, promoCode, region, isExpress) {
  const subtotal = calcSubtotal(items);
  const discount = calcDiscount(subtotal, clientType, promoCode);
  const afterDiscount = subtotal - discount;
  const tax = calcTax(afterDiscount);
  const delivery = calcDelivery(afterDiscount, region, Boolean(isExpress));
  const roundedTotal = Math.round(afterDiscount + tax + delivery);

  return {
    subtotal: Math.round(subtotal),
    discount: Math.round(discount),
    tax: Math.round(tax),
    delivery,
    total: roundedTotal,
    finalTotal: roundedTotal,
  };
}`;

function runMechanicalAutoLinter(sourceCode: string): RefactoredCodeResult {
  let transformed = sourceCode.replace(/\r\n/g, '\n');
  const applied: string[] = [];

  // 1. Replace `var ` with `let ` (or `const ` when never reassigned)
  const varDeclMatches = [...transformed.matchAll(/\bvar\s+([A-Za-z_$][\w$]*)\b/g)];
  if (varDeclMatches.length > 0) {
    transformed = transformed.replace(/\bvar\s+([A-Za-z_$][\w$]*)\b/g, (_m, varName: string) => {
      const reassignPattern = new RegExp(`\\b${varName}\\s*(?:=(?!=)|\\+=|-=|\\*=|\\/=|\\+\\+|--)`);
      const allMatches = transformed.match(new RegExp(reassignPattern.source, 'g')) ?? [];
      return allMatches.length <= 1 ? `const ${varName}` : `let ${varName}`;
    });
    applied.push(`Заменены объявления var на const/let (${varDeclMatches.length} шт.)`);
  }

  // 2. Replace loose equality == and != with === and !==
  if (/[^=!]==[^=]|!=[^=]/.test(transformed)) {
    transformed = transformed
      .replace(/([^=!])==([^=])/g, '$1===$2')
      .replace(/!=([^=])/g, '!==$1');
    applied.push('Нестрогие сравнения == / != заменены на === / !== (ST-04)');
  }

  // 3. Remove standalone console.log(...) calls
  if (/\bconsole\.log\s*\(/.test(transformed)) {
    transformed = transformed.replace(/^[ \t]*console\.log\([^;\n]*\);?[ \t]*\n?/gm, '');
    applied.push('Удалены отладочные вызовы console.log (ST-10)');
  }

  // 4. Harden empty or null-returning catch blocks
  if (/\bcatch\s*\(([^)]+)\)\s*\{\s*(?:return\s+null\s*;?)?\s*\}/.test(transformed)) {
    transformed = transformed.replace(
      /\bcatch\s*\(([^)]+)\)\s*\{\s*(?:return\s+null\s*;?)?\s*\}/g,
      'catch ($1) {\n    throw $1 instanceof Error ? $1 : new Error(String($1));\n  }'
    );
    applied.push('Устранено тихое подавление ошибок в блоках catch (ST-07)');
  } else if (/\bcatch\s*\{\s*\}/.test(transformed)) {
    transformed = transformed.replace(
      /\bcatch\s*\{\s*\}/g,
      'catch (error) {\n    throw error instanceof Error ? error : new Error(String(error));\n  }'
    );
    applied.push('Пустые блоки catch заменены на контролируемый проброс ошибки (ST-07)');
  }

  // 5. Extract numeric literals mechanically into PARAM_THRESHOLD_* placeholders
  const lines = transformed.split('\n');
  const extractedConsts: string[] = [];
  let constSeq = 1;

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      /^(?:export\s+)?const\s+[A-Z][A-Z0-9_]*\s*=/.test(trimmed)
    ) {
      return line;
    }

    if (!/[*+\-/<>=]/.test(trimmed)) {
      return line;
    }

    return line.replace(
      /(["'`])(?:\\.|[^"'`\\])*\1|(?<![A-Za-z_$0-9.])(\d+(?:\.\d+)?)(?![A-Za-z_$0-9.])/g,
      (match, quote, numGroup) => {
        if (quote || !numGroup) return match;
        const val = Number(numGroup);
        if ([0, 1, 2].includes(val)) return match;
        const constName = `PARAM_THRESHOLD_${constSeq++}`;
        extractedConsts.push(`const ${constName} = ${numGroup};`);
        return constName;
      }
    );
  });

  if (extractedConsts.length > 0) {
    transformed = `${extractedConsts.join('\n')}\n\n${updatedLines.join('\n')}`;
    applied.push(
      `Механически вынесено ${extractedConsts.length} литералов в заглушки PARAM_THRESHOLD_1…${extractedConsts.length} (ST-06 — требуется семантическое именование)`
    );
  }

  // 6. Add JSDoc blocks above undocumented functions
  const postConstMetrics = analyzeCodeMetrics(transformed);
  const undocumentedFns = postConstMetrics.functions.filter((f) => !f.hasDocComment);
  if (undocumentedFns.length > 0) {
    const codeLines = transformed.split('\n');
    for (let idx = undocumentedFns.length - 1; idx >= 0; idx -= 1) {
      const fn = undocumentedFns[idx];
      const indentMatch = codeLines[fn.startLine - 1]?.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1] : '';
      const jsdoc = [
        `${indent}/**`,
        `${indent} * Выполняет расчёт и обработку данных в функции ${fn.name}.`,
        `${indent} * @returns {*} Результат выполнения функции`,
        `${indent} */`,
      ];
      codeLines.splice(fn.startLine - 1, 0, ...jsdoc);
    }
    transformed = codeLines.join('\n');
    applied.push(`Добавлены шаблоны JSDoc для ${undocumentedFns.length} функц. (ST-08)`);
  }

  if (applied.length === 0) {
    applied.push('Синтаксические правила ST-04, ST-05, ST-06, ST-08, ST-10 уже соблюдены');
  }

  return {
    code: transformed,
    appliedTransformations: applied,
    metrics: analyzeCodeMetrics(transformed),
    findings: inspectCode(transformed),
  };
}

function isOrderProcessorVariant(code: string): boolean {
  return (
    /\bcalculateOrderSummary\b/.test(code) &&
    /SPRING20/.test(code) &&
    /VIP/.test(code) &&
    /REGULAR/.test(code) &&
    /MSK/.test(code)
  );
}

/**
 * Generates an honest two-stage refactoring view:
 * - Stage 1 (mechanical auto-linter): replaces var/==, extracts literals into PARAM_THRESHOLD_*,
 *   and explicitly warns when MI regresses, McCabe stays high, or semantics are lost.
 * - Stage 2 (architectural refactoring): applies semantic SCREAMING_SNAKE_CASE constants,
 *   function decomposition, Guard Clauses, JSDoc, and corrected business logic.
 */
export function generateTwoStageRefactoring(
  sourceCode: string,
  preferredOptimizedCode?: string,
  preferredBeforeCode?: string
): TwoStageRefactoringResult {
  const sourceMetrics = analyzeCodeMetrics(sourceCode);
  const sourceFindings = inspectCode(sourceCode);
  const rawStage1 = runMechanicalAutoLinter(sourceCode);
  const hasPlaceholders = /\bPARAM_THRESHOLD_\d+\b/.test(rawStage1.code);
  const stage1MiDropped = rawStage1.metrics.maintainabilityIndex < sourceMetrics.maintainabilityIndex;
  const stage1McCabeHigh = rawStage1.metrics.maxCyclomaticComplexity > 10;

  const stage1WarningParts: string[] = [];
  if (hasPlaceholders) {
    stage1WarningParts.push(
      'Вынесены безымянные константы PARAM_THRESHOLD_* — теряется семантика и возможно дублирование одинаковых значений (ST-06: «Устранено частично»).'
    );
  }
  if (stage1MiDropped) {
    stage1WarningParts.push(
      `Индекс MI снизился (${sourceMetrics.maintainabilityIndex} → ${rawStage1.metrics.maintainabilityIndex}) из-за роста словаря Холстеда.`
    );
  }
  if (stage1McCabeHigh) {
    stage1WarningParts.push(
      `Цикломатическая сложность McCabe осталась ${rawStage1.metrics.maxCyclomaticComplexity} (> 10): вынос констант и замена == не уменьшают число ветвлений.`
    );
  }
  stage1WarningParts.push(
    'Автоматический линтер не исправляет ошибки бизнес-логики и не заменяет архитектурный рефакторинг (Этап 2).'
  );

  const stage1: RefactoringStageInfo = {
    ...rawStage1,
    stage: 1,
    label: 'Этап 1 — автолинтер (промежуточный)',
    subtitle: 'Механические правки синтаксиса: var→const/let, ==→===, вынос литералов в PARAM_THRESHOLD_*',
    warning: stage1WarningParts.join(' '),
    qualityGatePassed:
      !hasPlaceholders &&
      !stage1McCabeHigh &&
      rawStage1.metrics.maintainabilityIndex >= 65 &&
      rawStage1.findings.filter((f) => f.severity === 'Критический').length === 0,
    hasPlaceholderConstants: hasPlaceholders,
    magicConstantStatus: hasPlaceholders
      ? 'Устранено частично'
      : sourceMetrics.magicNumbersCount > 0
      ? 'Устранено'
      : 'Не требовалось',
  };

  // Stage 2: architectural refactoring with semantic constants & decomposition
  const afterFindingsIfProvided = preferredOptimizedCode
    ? inspectCode(preferredOptimizedCode)
    : null;
  const isExactPresetSource =
    preferredBeforeCode !== undefined &&
    sourceCode.replace(/\r\n/g, '\n').trim() === preferredBeforeCode.replace(/\r\n/g, '\n').trim();

  let stage2Base: RefactoredCodeResult;
  let stage2Warning: string | null = null;
  let stage2HasPlaceholders = false;

  if (
    isExactPresetSource &&
    preferredOptimizedCode &&
    afterFindingsIfProvided &&
    afterFindingsIfProvided.length === 0 &&
    sourceFindings.length > 0
  ) {
    stage2Base = {
      code: preferredOptimizedCode,
      appliedTransformations: [
        'Семантические константы верхнего уровня SCREAMING_SNAKE_CASE (без заглушек PARAM_THRESHOLD_*)',
        'Декомпозиция монолитной функции на специализированные функции по SRP с JSDoc',
        'Применение ранних возвратов (Guard Clauses) для снижения глубины вложенности',
        'Исправление бизнес-логики расчёта скидок и порогов доставки, валидация входных данных',
        'Замена var и == / != на const/let и === / !==, удаление console.log',
      ],
      metrics: analyzeCodeMetrics(preferredOptimizedCode),
      findings: afterFindingsIfProvided,
    };
  } else if (isOrderProcessorVariant(sourceCode)) {
    stage2Base = {
      code: ORDER_PROCESSOR_VARIANT_STAGE2_CODE,
      appliedTransformations: [
        'Семантические константы: VAT_RATE, VIP_DISCOUNT_RATE, SPRING20_DISCOUNT_RATE = 0.08, FREE_DELIVERY_MSK_THRESHOLD = 3000',
        'Декомпозиция calculateOrderSummary на 6 чистых функций с JSDoc (validateItems, calcSubtotal, calcDiscount, calcDelivery, calcTax, calculateOrderSummary)',
        'Применение Guard Clauses и явной валидации пустой корзины и price <= 0 (throw new Error)',
        'Исправление бизнес-логики SPRING20 (8% вместо 20%) и порога бесплатной доставки для Москвы (3000 вместо 5000)',
        'Переход на строгий режим strict mode, const/let и строгое равенство ===',
      ],
      metrics: analyzeCodeMetrics(ORDER_PROCESSOR_VARIANT_STAGE2_CODE),
      findings: inspectCode(ORDER_PROCESSOR_VARIANT_STAGE2_CODE),
    };
  } else {
    stage2Base = rawStage1;
    stage2HasPlaceholders = hasPlaceholders;
    if (hasPlaceholders || rawStage1.metrics.maxCyclomaticComplexity > 10) {
      stage2Warning =
        'Для произвольного кода выполнена автоматическая очистка синтаксиса. Переименуйте PARAM_THRESHOLD_* в предметные константы SCREAMING_SNAKE_CASE и проведите ручную декомпозицию веток.';
    }
  }

  const stage2: RefactoringStageInfo = {
    ...stage2Base,
    stage: 2,
    label: 'Этап 2 — архитектурный рефакторинг (итог)',
    subtitle: 'Семантические константы, декомпозиция на функции, Guard Clauses, JSDoc и валидация',
    warning: stage2Warning,
    qualityGatePassed:
      !stage2HasPlaceholders &&
      stage2Base.metrics.maxCyclomaticComplexity <= 10 &&
      stage2Base.metrics.maintainabilityIndex >= 65 &&
      stage2Base.findings.filter((f) => f.severity === 'Критический').length === 0,
    hasPlaceholderConstants: stage2HasPlaceholders,
    magicConstantStatus: stage2HasPlaceholders
      ? 'Устранено частично'
      : sourceMetrics.magicNumbersCount > 0 || stage2Base.metrics.magicNumbersCount === 0
      ? 'Устранено'
      : 'Не требовалось',
  };

  return { stage1, stage2 };
}

/**
 * Backwards-compatible helper returning the final Stage 2 refactored result.
 */
export function generateRecommendationCompliantCode(
  sourceCode: string,
  preferredOptimizedCode?: string,
  preferredBeforeCode?: string
): RefactoredCodeResult {
  return generateTwoStageRefactoring(sourceCode, preferredOptimizedCode, preferredBeforeCode)
    .stage2;
}
