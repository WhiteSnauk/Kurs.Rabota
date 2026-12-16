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
      title: `Вынести «магические числа» (${beforeMetrics.magicNumbersCount} шт.) в именованные константы`,
      targetLocation: `Строки: ${linesList}${magicFindings.length > 8 ? '…' : ''}`,
      rationale: `В логике расчётов обнаружено ${beforeMetrics.magicNumbersCount} неименованных числовых коэффициентов (стр. ${linesList}).`,
      action:
        'Определить константы верхнего уровня в нотации SCREAMING_SNAKE_CASE (пороги, ставки, лимиты), чтобы изменение бизнес-правил не требовало поиска чисел по коду.',
      gate: '0 магических чисел в условных и арифметических выражениях',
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
      targetLocation: undocumentedNames.length > 0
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

/**
 * Produces a fully refactored version of the analyzed code that applies
 * all standard recommendations (strict equality, const/let, constant extraction,
 * catch hardening, JSDoc generation, and console.log cleanup).
 */
export function generateRecommendationCompliantCode(
  sourceCode: string,
  preferredOptimizedCode?: string,
  preferredBeforeCode?: string
): RefactoredCodeResult {
  const sourceFindings = inspectCode(sourceCode);
  const afterFindingsIfProvided = preferredOptimizedCode
    ? inspectCode(preferredOptimizedCode)
    : null;

  const isExactPresetSource =
    preferredBeforeCode !== undefined &&
    sourceCode.replace(/\r\n/g, '\n').trim() === preferredBeforeCode.replace(/\r\n/g, '\n').trim();

  if (
    isExactPresetSource &&
    preferredOptimizedCode &&
    afterFindingsIfProvided &&
    afterFindingsIfProvided.length === 0 &&
    sourceFindings.length > 0
  ) {
    const metrics = analyzeCodeMetrics(preferredOptimizedCode);
    return {
      code: preferredOptimizedCode,
      appliedTransformations: [
        'Декомпозиция монолитной функции на специализированные модули (SRP)',
        'Применение ранних возвратов (Guard Clauses) для снижения глубины вложенности',
        'Вынесение всех числовых коэффициентов в именованные константы верхнего уровня',
        'Замена var и нестрогих сравнений == / != на const/let и === / !==',
        'Замена подавляющего catch на явную валидацию с выбросом Error и добавление JSDoc',
      ],
      metrics,
      findings: afterFindingsIfProvided,
    };
  }

  // Otherwise, deterministically transform the user's custom analyzed code!
  let transformed = sourceCode.replace(/\r\n/g, '\n');
  const applied: string[] = [];

  // 1. Replace `var ` with `let ` (or `const ` when never reassigned)
  const varDeclMatches = [...transformed.matchAll(/\bvar\s+([A-Za-z_$][\w$]*)\b/g)];
  if (varDeclMatches.length > 0) {
    transformed = transformed.replace(/\bvar\s+([A-Za-z_$][\w$]*)\b/g, (_m, varName: string) => {
      const reassignPattern = new RegExp(`\\b${varName}\\s*(?:=(?!=)|\\+=|-=|\\*=|\\/=|\\+\\+|--)`);
      // Count occurrences after declaration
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

  // 5. Extract numeric literals in expressions into named constants at the top
  const lines = transformed.split('\n');
  const extractedConsts: string[] = [];
  const usedNames = new Set<string>();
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

    // Replace magic numbers outside strings
    return line.replace(
      /(["'`])(?:\\.|[^"'`\\])*\1|(?<![A-Za-z_$0-9.])(\d+(?:\.\d+)?)(?![A-Za-z_$0-9.])/g,
      (match, quote, numGroup) => {
        if (quote || !numGroup) return match;
        const val = Number(numGroup);
        if ([0, 1, 2].includes(val)) return match;
        const constName = `PARAM_THRESHOLD_${constSeq++}`;
        if (!usedNames.has(constName)) {
          usedNames.add(constName);
          extractedConsts.push(`const ${constName} = ${numGroup};`);
        }
        return constName;
      }
    );
  });

  if (extractedConsts.length > 0) {
    transformed = `${extractedConsts.join('\n')}\n\n${updatedLines.join('\n')}`;
    applied.push(`Вынесено «магических чисел» в константы: ${extractedConsts.length} шт. (ST-06)`);
  }

  // 6. Add JSDoc blocks above undocumented functions
  const postConstMetrics = analyzeCodeMetrics(transformed);
  const undocumentedFns = postConstMetrics.functions.filter((f) => !f.hasDocComment);
  if (undocumentedFns.length > 0) {
    const codeLines = transformed.split('\n');
    // Insert from bottom to top so line indices remain valid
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
    applied.push(`Добавлена JSDoc-документация для ${undocumentedFns.length} функц. (ST-08)`);
  }

  if (applied.length === 0) {
    applied.push('Код уже соответствует автоматическим правилам стандарта ST-01–ST-10');
  }

  const finalMetrics = analyzeCodeMetrics(transformed);
  const finalFindings = inspectCode(transformed);

  return {
    code: transformed,
    appliedTransformations: applied,
    metrics: finalMetrics,
    findings: finalFindings,
  };
}
