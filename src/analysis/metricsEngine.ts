import { CodeMetrics, FunctionMetric, MetricDelta } from './types';

interface LineClassification {
  raw: string;
  trimmed: string;
  isBlank: boolean;
  isCommentOnly: boolean;
  codeWithoutStringsAndComments: string;
}

const JS_OPERATORS = new Set([
  '+', '-', '*', '/', '%', '**', '++', '--',
  '=', '+=', '-=', '*=', '/=', '%=',
  '==', '===', '!=', '!==', '<', '<=', '>', '>=',
  '&&', '||', '??', '!', '&', '|', '^', '~', '<<', '>>', '>>>',
  '?', ':', '=>', '.', '...', 'typeof', 'instanceof', 'in', 'new', 'return',
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break',
  'continue', 'try', 'catch', 'finally', 'throw', 'const', 'let', 'var', 'function',
]);

/**
 * Strips string literals and comments line-by-line while preserving line boundaries
 * so complexity, nesting, and Halstead tokens remain accurate.
 */
function classifyLines(source: string): LineClassification[] {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const results: LineClassification[] = [];
  let inBlockComment = false;

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      results.push({
        raw,
        trimmed,
        isBlank: true,
        isCommentOnly: false,
        codeWithoutStringsAndComments: '',
      });
      continue;
    }

    let codeOut = '';
    let i = 0;
    let hadCode = false;
    let hadComment = false;

    while (i < raw.length) {
      const ch = raw[i];
      const next = raw[i + 1] ?? '';

      if (inBlockComment) {
        hadComment = true;
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 2;
        } else {
          i += 1;
        }
        continue;
      }

      if (ch === '/' && next === '*') {
        hadComment = true;
        inBlockComment = true;
        i += 2;
        continue;
      }

      if (ch === '/' && next === '/') {
        hadComment = true;
        break;
      }

      if (ch === '"' || ch === "'" || ch === '`') {
        hadCode = true;
        const quote = ch;
        codeOut += ' STR ';
        i += 1;
        while (i < raw.length) {
          if (raw[i] === '\\') {
            i += 2;
            continue;
          }
          if (raw[i] === quote) {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }

      if (!/\s/.test(ch)) {
        hadCode = true;
      }
      codeOut += ch;
      i += 1;
    }

    results.push({
      raw,
      trimmed,
      isBlank: false,
      isCommentOnly: !hadCode && hadComment,
      codeWithoutStringsAndComments: codeOut,
    });
  }

  return results;
}

function countDecisionPoints(code: string): number {
  let count = 0;
  const keywordMatches = code.match(/\b(if|for|while|case|catch)\b/g);
  if (keywordMatches) {
    count += keywordMatches.length;
  }
  // Avoid double-counting `else if` as both `else` and `if` (only `if` counts)
  const logicalOps = code.match(/&&|\|\||\?\?/g);
  if (logicalOps) {
    count += logicalOps.length;
  }
  // Ternary operator `?` (exclude optional chaining `?.` and nullish `??`)
  const sanitizedTernary = code.replace(/\?\./g, '').replace(/\?\?/g, '');
  const ternaryMatches = sanitizedTernary.match(/\?/g);
  if (ternaryMatches) {
    count += ternaryMatches.length;
  }
  return count;
}

function countControlKeywordsForCognitive(code: string): Array<{ token: string; isElse: boolean }> {
  const matches = code.match(/\b(if|else|for|while|switch|catch)\b|&&|\|\||\?\?/g) ?? [];
  return matches.map((token) => ({
    token,
    isElse: token === 'else',
  }));
}

interface FunctionCandidate {
  name: string;
  startLineIdx: number;
  paramsCount: number;
  hasDocComment: boolean;
}

function detectFunctionStart(
  lines: LineClassification[],
  idx: number
): FunctionCandidate | null {
  const line = lines[idx].codeWithoutStringsAndComments.trim();
  if (!line) return null;

  // Match `function foo(a, b)` or `export function foo(a, b)` or `async function foo(a, b)`
  const fnDecl = line.match(
    /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/
  );
  if (fnDecl) {
    const params = fnDecl[2]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      name: fnDecl[1],
      startLineIdx: idx,
      paramsCount: params.length,
      hasDocComment: checkPrecedingDocComment(lines, idx),
    };
  }

  // Match `const foo = (a, b) => {` or `const foo = function(a, b) {`
  const arrowDecl = line.match(
    /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*\{?/
  );
  if (arrowDecl) {
    const rawParams = arrowDecl[2] ?? arrowDecl[3] ?? '';
    const params = rawParams
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      name: arrowDecl[1],
      startLineIdx: idx,
      paramsCount: params.length,
      hasDocComment: checkPrecedingDocComment(lines, idx),
    };
  }

  // Match class method `calculateTotal(items, user) {` (exclude control keywords)
  const methodDecl = line.match(
    /^(?:public|private|protected|static|async|\s)*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*(?::\s*[\w<>\[\]|&\s]+)?\s*\{/
  );
  if (
    methodDecl &&
    !['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(methodDecl[1])
  ) {
    const params = methodDecl[2]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      name: methodDecl[1],
      startLineIdx: idx,
      paramsCount: params.length,
      hasDocComment: checkPrecedingDocComment(lines, idx),
    };
  }

  return null;
}

function checkPrecedingDocComment(lines: LineClassification[], idx: number): boolean {
  for (let i = idx - 1; i >= Math.max(0, idx - 4); i -= 1) {
    const trimmed = lines[i].trimmed;
    if (trimmed.length === 0) continue;
    if (trimmed.endsWith('*/') || trimmed.startsWith('/**') || trimmed.startsWith('*') || trimmed.startsWith('//')) {
      return true;
    }
    break;
  }
  return false;
}

function extractFunctions(lines: LineClassification[]): FunctionMetric[] {
  const functions: FunctionMetric[] = [];
  let i = 0;

  while (i < lines.length) {
    const candidate = detectFunctionStart(lines, i);
    if (!candidate) {
      i += 1;
      continue;
    }

    let braceDepth = 0;
    let foundOpeningBrace = false;
    let endIdx = i;
    let localNestingBase = -1;
    let maxLocalNesting = 0;
    let complexity = 1;
    let cognitive = 0;

    for (let j = i; j < lines.length; j += 1) {
      const code = lines[j].codeWithoutStringsAndComments;

      if (foundOpeningBrace) {
        const currentRelNesting = Math.max(0, braceDepth - localNestingBase);
        const tokens = countControlKeywordsForCognitive(code);
        for (const t of tokens) {
          if (t.isElse) {
            cognitive += 1;
          } else if (t.token === '&&' || t.token === '||' || t.token === '??') {
            cognitive += 1;
          } else {
            cognitive += 1 + currentRelNesting;
          }
        }
        complexity += countDecisionPoints(code);
      } else {
        complexity += countDecisionPoints(code);
      }

      for (const ch of code) {
        if (ch === '{') {
          braceDepth += 1;
          if (!foundOpeningBrace) {
            foundOpeningBrace = true;
            localNestingBase = braceDepth;
          } else {
            const relDepth = braceDepth - localNestingBase;
            if (relDepth > maxLocalNesting) {
              maxLocalNesting = relDepth;
            }
          }
        } else if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        }
      }

      endIdx = j;
      if (foundOpeningBrace && braceDepth === 0) {
        break;
      }
    }

    functions.push({
      name: candidate.name,
      startLine: i + 1,
      endLine: endIdx + 1,
      linesCount: endIdx - i + 1,
      paramsCount: candidate.paramsCount,
      cyclomaticComplexity: complexity,
      cognitiveComplexity: cognitive,
      maxNestingDepth: maxLocalNesting,
      hasDocComment: candidate.hasDocComment,
    });

    i = endIdx + 1;
  }

  return functions;
}

function computeHalstead(lines: LineClassification[]) {
  const operators = new Set<string>();
  const operands = new Set<string>();
  let totalOperators = 0;
  let totalOperands = 0;

  const fullCode = lines.map((l) => l.codeWithoutStringsAndComments).join('\n');
  const tokens =
    fullCode.match(
      /===|!==|==|!=|<=|>=|&&|\|\||\?\?|\+\+|--|\+=|-=|\*=|\/=|=>|\.\.\.|[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|[+\-*/%=<>!&|^~?:.]/g
    ) ?? [];

  for (const token of tokens) {
    if (JS_OPERATORS.has(token)) {
      operators.add(token);
      totalOperators += 1;
    } else {
      operands.add(token);
      totalOperands += 1;
    }
  }

  const n1 = Math.max(1, operators.size);
  const n2 = Math.max(1, operands.size);
  const N1 = totalOperators;
  const N2 = totalOperands;
  const vocabulary = n1 + n2;
  const length = N1 + N2;
  const volume = length > 0 ? Math.round(length * Math.log2(Math.max(2, vocabulary))) : 0;
  const difficulty = (n1 / 2) * (N2 / n2);
  const effort = Math.round(volume * difficulty);

  return {
    vocabulary,
    length,
    volume,
    effort,
  };
}

function countMagicNumbers(lines: LineClassification[]): number {
  let count = 0;
  for (const line of lines) {
    const code = line.codeWithoutStringsAndComments.trim();
    if (!code) continue;
    // Constants declared at top-level with SCREAMING_SNAKE_CASE or const NAME = number are allowed
    if (/^(?:export\s+)?const\s+[A-Z][A-Z0-9_]*\s*=/.test(code)) {
      continue;
    }
    const nums = code.match(/(?<![A-Za-z_$0-9.])\d+(?:\.\d+)?(?![A-Za-z_$0-9.])/g) ?? [];
    for (const numStr of nums) {
      const val = Number(numStr);
      // 0, 1, -1, 2, 100 (basic indexing/percentages) are standard literals unless inside complex branch
      if (![0, 1, 2].includes(val)) {
        count += 1;
      }
    }
  }
  return count;
}

function countFanOut(lines: LineClassification[], definedFnNames: Set<string>): number {
  const externalCalls = new Set<string>();
  const fullCode = lines.map((l) => l.codeWithoutStringsAndComments).join('\n');

  const importMatches = fullCode.matchAll(/import\s+.*?\s+from\s+STR/g);
  for (const m of importMatches) {
    externalCalls.add(`import:${m[0]}`);
  }

  const callMatches = fullCode.matchAll(/([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(/g);
  const ignoredKeywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof']);
  for (const match of callMatches) {
    const callee = match[1];
    if (ignoredKeywords.has(callee)) continue;
    if (!definedFnNames.has(callee)) {
      externalCalls.add(callee);
    }
  }

  return externalCalls.size;
}

export function analyzeCodeMetrics(source: string): CodeMetrics {
  const lines = classifyLines(source);
  const totalLines = lines.length;
  const blankLines = lines.filter((l) => l.isBlank).length;
  const commentLines = lines.filter((l) => l.isCommentOnly).length;
  const sloc = totalLines - blankLines - commentLines;
  const commentDensityPercent =
    sloc + commentLines > 0
      ? Number(((commentLines / (sloc + commentLines)) * 100).toFixed(1))
      : 0;

  const functions = extractFunctions(lines);
  const functionCount = functions.length;
  const avgFunctionLength =
    functionCount > 0
      ? Number(
          (
            functions.reduce((sum, fn) => sum + fn.linesCount, 0) / functionCount
          ).toFixed(1)
        )
      : sloc;
  const maxFunctionLength =
    functionCount > 0 ? Math.max(...functions.map((fn) => fn.linesCount)) : sloc;

  // Whole-file complexity and nesting fallback if top-level script has no named functions
  let globalDepth = 0;
  let globalMaxNesting = 0;
  let globalComplexity = 1;
  let globalCognitive = 0;

  for (const line of lines) {
    const code = line.codeWithoutStringsAndComments;
    globalComplexity += countDecisionPoints(code);
    const tokens = countControlKeywordsForCognitive(code);
    for (const t of tokens) {
      if (t.isElse || t.token === '&&' || t.token === '||' || t.token === '??') {
        globalCognitive += 1;
      } else {
        globalCognitive += 1 + globalDepth;
      }
    }
    for (const ch of code) {
      if (ch === '{') {
        globalDepth += 1;
        if (globalDepth > globalMaxNesting) globalMaxNesting = globalDepth;
      } else if (ch === '}') {
        globalDepth = Math.max(0, globalDepth - 1);
      }
    }
  }

  const totalCyclomaticComplexity =
    functionCount > 0
      ? functions.reduce((sum, fn) => sum + fn.cyclomaticComplexity, 0)
      : globalComplexity;

  const avgCyclomaticComplexity =
    functionCount > 0
      ? Number((totalCyclomaticComplexity / functionCount).toFixed(1))
      : globalComplexity;

  const maxCyclomaticComplexity =
    functionCount > 0
      ? Math.max(...functions.map((fn) => fn.cyclomaticComplexity))
      : globalComplexity;

  const cognitiveComplexity =
    functionCount > 0
      ? functions.reduce((sum, fn) => sum + fn.cognitiveComplexity, 0)
      : globalCognitive;

  const maxNestingDepth =
    functionCount > 0
      ? Math.max(...functions.map((fn) => fn.maxNestingDepth))
      : globalMaxNesting;

  const halstead = computeHalstead(lines);
  const definedNames = new Set(functions.map((f) => f.name));
  const fanOut = countFanOut(lines, definedNames);
  const magicNumbersCount = countMagicNumbers(lines);

  // Cohesion index (0-100%): penalizes monolithic functions (>30 lines), excessive params (>3), and magic literals
  const smallFunctionsRatio =
    functionCount > 0
      ? functions.filter((f) => f.linesCount <= 30 && f.cyclomaticComplexity <= 8).length /
        functionCount
      : sloc <= 30
      ? 1
      : 0.3;
  const documentedRatio =
    functionCount > 0
      ? functions.filter((f) => f.hasDocComment).length / functionCount
      : commentLines > 0
      ? 1
      : 0;
  const rawCohesion =
    smallFunctionsRatio * 70 +
    documentedRatio * 20 +
    Math.max(0, 10 - magicNumbersCount * 1.5);
  const cohesionPercent = Math.round(Math.max(15, Math.min(100, rawCohesion)));

  // Normalized SEI Maintainability Index (0 to 100)
  // Computed per-function (averaged) when functions are defined, matching SEI/VS granularity,
  // so extracting top-level named constants and JSDoc comments improves maintainability accurately.
  const commentRatio = totalLines > 0 ? commentLines / totalLines : 0;
  const computeRawMi = (targetSloc: number, targetVolume: number, targetMcCabe: number) => {
    const raw =
      171 -
      5.2 * Math.log(Math.max(1, targetVolume)) -
      0.23 * targetMcCabe -
      16.2 * Math.log(Math.max(1, targetSloc)) +
      50 * Math.sin(Math.sqrt(2.4 * commentRatio));
    return Math.max(0, Math.min(100, (raw / 171) * 100));
  };

  let maintainabilityIndexValue: number;
  if (functionCount > 0) {
    const avgFnSloc =
      functions.reduce((sum, fn) => sum + fn.linesCount, 0) / functionCount;
    const avgFnVolume = Math.max(20, halstead.volume / functionCount);
    const fnMiSum = functions.reduce(
      (sum, fn) =>
        sum +
        computeRawMi(
          fn.linesCount,
          Math.max(20, (halstead.volume * fn.linesCount) / Math.max(1, sloc)),
          fn.cyclomaticComplexity
        ),
      0
    );
    const avgFnMi = fnMiSum / functionCount;
    // Blend 85% average function MI with 15% module-level compactness
    const moduleMi = computeRawMi(avgFnSloc, avgFnVolume, avgCyclomaticComplexity);
    maintainabilityIndexValue = avgFnMi * 0.85 + moduleMi * 0.15;
  } else {
    maintainabilityIndexValue = computeRawMi(sloc, halstead.volume, maxCyclomaticComplexity);
  }

  const maintainabilityIndex = Number(maintainabilityIndexValue.toFixed(1));

  return {
    totalLines,
    sloc,
    commentLines,
    blankLines,
    commentDensityPercent,
    functionCount,
    avgFunctionLength,
    maxFunctionLength,
    totalCyclomaticComplexity,
    avgCyclomaticComplexity,
    maxCyclomaticComplexity,
    cognitiveComplexity,
    maxNestingDepth,
    halsteadVocabulary: halstead.vocabulary,
    halsteadLength: halstead.length,
    halsteadVolume: halstead.volume,
    halsteadEffort: halstead.effort,
    fanOut,
    magicNumbersCount,
    cohesionPercent,
    maintainabilityIndex,
    functions,
  };
}

export function compareMetrics(before: CodeMetrics, after: CodeMetrics): MetricDelta[] {
  const buildDelta = (
    key: string,
    label: string,
    category: MetricDelta['category'],
    unit: string,
    bVal: number,
    aVal: number,
    betterDirection: 'lower' | 'higher',
    normThreshold: string
  ): MetricDelta => {
    const diff = Number((aVal - bVal).toFixed(1));
    const percentChange =
      bVal !== 0 ? Number((((aVal - bVal) / Math.abs(bVal)) * 100).toFixed(1)) : 0;
    const improved =
      betterDirection === 'lower' ? aVal <= bVal : aVal >= bVal;

    return {
      key,
      label,
      category,
      unit,
      before: bVal,
      after: aVal,
      diff,
      percentChange,
      betterDirection,
      improved,
      normThreshold,
    };
  };

  return [
    buildDelta(
      'maxCyclomaticComplexity',
      'Макс. цикломатическая сложность (McCabe)',
      'Сложность',
      'ед.',
      before.maxCyclomaticComplexity,
      after.maxCyclomaticComplexity,
      'lower',
      '≤ 10'
    ),
    buildDelta(
      'avgCyclomaticComplexity',
      'Средняя цикломатическая сложность функции',
      'Сложность',
      'ед.',
      before.avgCyclomaticComplexity,
      after.avgCyclomaticComplexity,
      'lower',
      '≤ 5'
    ),
    buildDelta(
      'cognitiveComplexity',
      'Когнитивная сложность кода',
      'Сложность',
      'баллы',
      before.cognitiveComplexity,
      after.cognitiveComplexity,
      'lower',
      '≤ 15'
    ),
    buildDelta(
      'maxNestingDepth',
      'Максимальная глубина вложенности',
      'Сложность',
      'уровни',
      before.maxNestingDepth,
      after.maxNestingDepth,
      'lower',
      '≤ 3'
    ),
    buildDelta(
      'maintainabilityIndex',
      'Индекс поддерживаемости (MI)',
      'Сопровождаемость',
      'из 100',
      before.maintainabilityIndex,
      after.maintainabilityIndex,
      'higher',
      '≥ 65'
    ),
    buildDelta(
      'cohesionPercent',
      'Индекс связности и модульности (Cohesion)',
      'Связность',
      '%',
      before.cohesionPercent,
      after.cohesionPercent,
      'higher',
      '≥ 75%'
    ),
    buildDelta(
      'maxFunctionLength',
      'Макс. длина одной функции',
      'Размер',
      'строк',
      before.maxFunctionLength,
      after.maxFunctionLength,
      'lower',
      '≤ 30'
    ),
    buildDelta(
      'sloc',
      'Исполняемые строки кода (SLOC)',
      'Размер',
      'строк',
      before.sloc,
      after.sloc,
      'lower',
      'Компактно'
    ),
    buildDelta(
      'commentDensityPercent',
      'Плотность документирования (JSDoc)',
      'Сопровождаемость',
      '%',
      before.commentDensityPercent,
      after.commentDensityPercent,
      'higher',
      '15–30%'
    ),
    buildDelta(
      'halsteadVolume',
      'Объём программы по Холстеду (V)',
      'Сложность',
      'бит',
      before.halsteadVolume,
      after.halsteadVolume,
      'lower',
      'Ниже — проще'
    ),
    buildDelta(
      'fanOut',
      'Внешнее сцепление (Fan-Out)',
      'Связность',
      'связей',
      before.fanOut,
      after.fanOut,
      'lower',
      '≤ 7'
    ),
    buildDelta(
      'magicNumbersCount',
      '«Магические числа» в логике',
      'Сопровождаемость',
      'шт.',
      before.magicNumbersCount,
      after.magicNumbersCount,
      'lower',
      '0'
    ),
  ];
}
