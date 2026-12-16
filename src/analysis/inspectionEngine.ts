import { analyzeCodeMetrics } from './metricsEngine';
import { InspectionFinding, InspectionRule } from './types';

export const CODING_STANDARD_RULES: InspectionRule[] = [
  {
    id: 'ST-01',
    title: 'Превышение длины функции (> 30 строк)',
    standardRef: 'Clean Code / ГОСТ Р ИСО/МЭК 25010 (Модульность)',
    severity: 'Средний',
    description: 'Слишком длинные функции нарушают принцип единственной ответственности и затрудняют тестирование.',
    recommendation: 'Декомпозировать функцию на независимые подзадачи длиной до 25–30 строк.',
  },
  {
    id: 'ST-02',
    title: 'Высокая цикломатическая сложность (M > 10)',
    standardRef: 'McCabe Threshold / ISO 25010 (Анализируемость)',
    severity: 'Критический',
    description: 'Большое число ветвлений экспоненциально увеличивает риск логических дефектов и число тестовых путей.',
    recommendation: 'Заменить вложенные ветвления на ранние возвраты (Guard Clauses) и таблицы стратегий.',
  },
  {
    id: 'ST-03',
    title: 'Глубокая вложенность блоков (> 3 уровней)',
    standardRef: 'ESLint max-depth / Clean Code',
    severity: 'Критический',
    description: 'Вложенность свыше 3 уровней снижает читаемость и резко повышает когнитивную нагрузку.',
    recommendation: 'Применить инверсию условий и извлечение вспомогательных функций.',
  },
  {
    id: 'ST-04',
    title: 'Нестрогое сравнение (== или !=)',
    standardRef: 'ESLint eqeqeq / JS Strict Standard',
    severity: 'Критический',
    description: 'Неявное приведение типов при == и != приводит к трудноотслеживаемым ошибкам логики.',
    recommendation: 'Использовать строгое сравнение === и !== во всех условных выражениях.',
  },
  {
    id: 'ST-05',
    title: 'Устаревшее объявление переменных через var',
    standardRef: 'ESLint no-var / Современный стандарт ES6+',
    severity: 'Средний',
    description: 'Область видимости var ограничена функцией и подвержена всплытию (hoisting), вызывая ошибки перезаписи.',
    recommendation: 'Заменить var на const (для неизменяемых ссылок) или let (для изменяемых в пределах блока).',
  },
  {
    id: 'ST-06',
    title: 'Использование «магических чисел» в расчётах',
    standardRef: 'ESLint no-magic-numbers / Clean Code',
    severity: 'Средний',
    description: 'Неименованные числовые коэффициенты в бизнес-логике затрудняют сопровождение и изменение тарифов/порогов.',
    recommendation: 'Вынести числовые константы в именованные константы верхнего уровня (SCREAMING_SNAKE_CASE).',
  },
  {
    id: 'ST-07',
    title: 'Подавление исключений в пустом блоке catch',
    standardRef: 'ISO 25010 (Надёжность / Устойчивость к ошибкам)',
    severity: 'Критический',
    description: 'Пустой блок catch или возврат null без обработки скрывает сбои и нарушает целостность данных.',
    recommendation: 'Явно валидировать входные данные и пробрасывать информативное исключение или возвращать структурированную ошибку.',
  },
  {
    id: 'ST-08',
    title: 'Отсутствие JSDoc-документации у публичных функций',
    standardRef: 'ГОСТ 19.401 / JSDoc Standard',
    severity: 'Низкий',
    description: 'Отсутствие описания входных параметров, возвращаемых значений и инвариантов снижает скорость сопровождения.',
    recommendation: 'Добавить структурированные JSDoc-комментарии (@param, @returns, @throws) для ключевых функций.',
  },
  {
    id: 'ST-09',
    title: 'Избыточное число параметров функции (> 5)',
    standardRef: 'ESLint max-params / Clean Code',
    severity: 'Средний',
    description: 'Большое число позиционных аргументов повышает вероятность ошибки при передаче параметров.',
    recommendation: 'Объединить связанные параметры в объект конфигурации/контекста.',
  },
  {
    id: 'ST-10',
    title: 'Отладочный вывод console.log в производственном коде',
    standardRef: 'ESLint no-console / Production Readiness',
    severity: 'Низкий',
    description: 'Неструктурированный вывод в консоль засоряет журналы и может раскрывать внутренние данные.',
    recommendation: 'Удалить отладочный console.log или заменить на централизованный логгер.',
  },
];

function findRule(ruleId: string): InspectionRule {
  return CODING_STANDARD_RULES.find((r) => r.id === ruleId) ?? CODING_STANDARD_RULES[0];
}

export function inspectCode(source: string): InspectionFinding[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const metrics = analyzeCodeMetrics(source);
  const findings: InspectionFinding[] = [];
  let seq = 1;

  const pushFinding = (
    ruleId: string,
    line: number,
    snippet: string,
    message: string
  ) => {
    const rule = findRule(ruleId);
    findings.push({
      id: `INSP-${String(seq).padStart(2, '0')}`,
      ruleId: rule.id,
      ruleTitle: rule.title,
      standardRef: rule.standardRef,
      severity: rule.severity,
      line,
      snippet: snippet.trim().slice(0, 96),
      message,
      recommendation: rule.recommendation,
      status: 'Выявлено',
      source: 'Автоматический анализ',
    });
    seq += 1;
  };

  // Function-level checks (ST-01, ST-02, ST-03, ST-08, ST-09)
  for (const fn of metrics.functions) {
    const fnSnippet = lines[fn.startLine - 1] ?? fn.name;

    if (fn.linesCount > 30) {
      pushFinding(
        'ST-01',
        fn.startLine,
        fnSnippet,
        `Функция «${fn.name}» занимает ${fn.linesCount} строк при допустимом пороге ≤ 30 строк.`
      );
    }

    if (fn.cyclomaticComplexity > 10) {
      pushFinding(
        'ST-02',
        fn.startLine,
        fnSnippet,
        `Функция «${fn.name}» имеет цикломатическую сложность M = ${fn.cyclomaticComplexity} (порог ≤ 10).`
      );
    }

    if (fn.maxNestingDepth > 3) {
      pushFinding(
        'ST-03',
        fn.startLine,
        fnSnippet,
        `В функции «${fn.name}» глубина вложенности достигает ${fn.maxNestingDepth} уровней (порог ≤ 3).`
      );
    }

    if (!fn.hasDocComment) {
      pushFinding(
        'ST-08',
        fn.startLine,
        fnSnippet,
        `У функции «${fn.name}» отсутствует JSDoc-комментарий с описанием назначения и параметров.`
      );
    }

    if (fn.paramsCount > 5) {
      pushFinding(
        'ST-09',
        fn.startLine,
        fnSnippet,
        `Функция «${fn.name}» принимает ${fn.paramsCount} параметров (рекомендуется ≤ 5).`
      );
    }
  }

  // Line-by-line checks (ST-04, ST-05, ST-06, ST-07, ST-10)
  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      continue;
    }

    // Strip string contents temporarily to avoid false positives inside strings
    const withoutStrings = raw
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''")
      .replace(/`(?:\\.|[^`\\])*`/g, '``');

    // ST-04: loose equality
    if (/[^=!]==[^=]|!=[^=]/.test(withoutStrings)) {
      pushFinding(
        'ST-04',
        lineNum,
        raw,
        `Обнаружено нестрогое сравнение (== / !=) в строке ${lineNum}.`
      );
    }

    // ST-05: var declaration
    if (/\bvar\s+[A-Za-z_$]/.test(withoutStrings)) {
      pushFinding(
        'ST-05',
        lineNum,
        raw,
        `Использовано устаревшее ключевое слово var в строке ${lineNum}.`
      );
    }

    // ST-06: magic numbers (ignore const SCREAMING_SNAKE_CASE definitions)
    if (!/^\s*(?:export\s+)?const\s+[A-Z][A-Z0-9_]*\s*=/.test(withoutStrings)) {
      const magicMatches = withoutStrings.match(/(?<![A-Za-z_$0-9.])\d+(?:\.\d+)?(?![A-Za-z_$0-9.])/g) ?? [];
      const significantMagic = magicMatches.filter((n) => ![0, 1, 2].includes(Number(n)));
      if (significantMagic.length > 0 && /[*+\-/<>=]/.test(withoutStrings)) {
        pushFinding(
          'ST-06',
          lineNum,
          raw,
          `Числовой литерал без именованной константы (${significantMagic.join(', ')}) в бизнес-логике.`
        );
      }
    }

    // ST-07: empty or swallowing catch block
    if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(withoutStrings)) {
      pushFinding(
        'ST-07',
        lineNum,
        raw,
        `Пустой блок catch подавляет исключение без обработки (строка ${lineNum}).`
      );
    } else if (/\bcatch\s*(?:\([^)]*\))?\s*\{/.test(withoutStrings)) {
      const nextLine = (lines[i + 1] ?? '').trim();
      const afterNext = (lines[i + 2] ?? '').trim();
      if (nextLine === '}' || (nextLine.startsWith('return null') && afterNext === '}')) {
        pushFinding(
          'ST-07',
          lineNum,
          `${raw} ${nextLine}`,
          `Блок catch скрывает ошибку или молча возвращает null без сигнализации сбоя.`
        );
      }
    }

    // ST-10: console.log
    if (/\bconsole\.log\s*\(/.test(withoutStrings)) {
      pushFinding(
        'ST-10',
        lineNum,
        raw,
        `Оставлен отладочный вызов console.log в строке ${lineNum}.`
      );
    }
  }

  return findings;
}
