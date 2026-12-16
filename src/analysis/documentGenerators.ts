import {
  CodeMetrics,
  InspectionFinding,
  MetricDelta,
  SlideContent,
  StudentMeta,
  TestExecutionResult,
  TestScenario,
} from './types';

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

  const rows = allFindings
    .map(
      (f) =>
        `| ${f.id} | ${f.ruleId} | ${f.severity} | Стр. ${f.line} | ${f.message} | ${f.recommendation} | ${f.status} |`
    )
    .join('\n');

  return `# Протокол инспекции кода № 1

**Объект инспектирования:** ${ctx.presetTitle}  
**Инспектор (разработчик):** ${ctx.meta.studentName}  
**Методика проверки:** Статический анализ правил кодирования (ISO/IEC 25010, Clean Code, ESLint Strict) + ручная ревизия  

## 1. Статистика выявленных несоответствий (исходная версия)

- **Всего замечаний в исходном коде:** ${allFindings.length}
- **Критических дефектов:** ${criticalCount}
- **Средней значимости:** ${mediumCount}
- **Низкой значимости:** ${lowCount}
- **Остаточных замечаний после оптимизации:** ${remainingAfter}

## 2. Реестр выявленных несоответствий

| ID | Код правила | Критичность | Локация | Описание несоответствия | Рекомендация по устранению | Статус |
| :--- | :---: | :---: | :---: | :--- | :--- | :---: |
${rows}

## 3. Заключение инспекционной комиссии

${
  remainingAfter === 0
    ? 'Все выявленные несоответствия стандартам кодирования (включая превышение сложности, глубокую вложенность, нестрогое сравнение и подавление исключений) устранены в оптимизированной версии кода и подтверждены повторным прогоном инспектора и тестовых сценариев.'
    : `Повторный прогон инспектора на оптимизированной версии выявил ${remainingAfter} остаточных несоответствий. Требуется доработка модуля до полного обнуления критических и средних замечаний.`
}
`;
}

export function generateExplanatoryNoteMarkdown(ctx: DefenseContext): string {
  const { meta, presetTitle, beforeMetrics, afterMetrics, beforeFindings, afterFindings, manualFindings, scenarios, testResults, coverageBefore, coverageAfter } = ctx;
  const totalBeforeFindings = beforeFindings.length + manualFindings.length;
  const passedBefore = testResults.filter((r) => r.passedBefore).length;
  const passedAfter = testResults.filter((r) => r.passedAfter).length;

  return `# ПОЯСНИТЕЛЬНАЯ ЗАПИСКА
к курсовой / выпускной практической работе по теме:
**«Оценка качества программного средства с помощью метрик и инспектирования кода»**

**Исполнитель:** ${meta.studentName}, группа ${meta.groupName}  
**Руководитель:** ${meta.supervisorName}  
**Учебное заведение:** ${meta.organizationName}, ${meta.year} г.  
**Репозиторий проекта:** ${meta.repoUrl}

---

## ВВЕДЕНИЕ

Актуальность темы обусловлена тем, что рост функциональной сложности современных программных систем напрямую влияет на стоимость их сопровождения, вероятность возникновения дефектов и сроки выпуска релизов. Системная оценка качества программного средства (ПС) невозможна без количественного измерения метрик кода и формализованного инспектирования на соответствие стандартам разработки.

**Цель работы:** провести комплексную оценку качества программного модуля («${presetTitle}») до и после оптимизации с использованием метрик размера, сложности, связности и покрытия, оформить протокол инспекции кода, разработать тестовые сценарии и сформулировать практические рекомендации.

**Формируемые компетенции:**
- **ПК 2.1:** Разработка программных модулей, анализ требований к качеству и архитектуре.
- **ПК 2.4:** Оценка качества, отладка и тестирование программных продуктов с применением метрик и тестовых сценариев.
- **ПК 2.5:** Сопровождение, рефакторинг и документирование программных средств в соответствии со стандартами.

---

## 1. АНАЛИЗ ТРЕБОВАНИЙ И ВЫБОР СИСТЕМЫ МЕТРИК КАЧЕСТВА

Для объективной оценки программного кода на базе модели качества **ГОСТ Р ИСО/МЭК 25010** выбраны четыре группы метрик:

1. **Метрики размера (Size):** физические строки (LOC), исполняемые строки кода (SLOC), плотность комментариев (%), количество и средняя длина функций.
2. **Метрики сложности (Complexity):** цикломатическая сложность Томаса Маккейба ($M$), когнитивная сложность, максимальная глубина вложенности блоков, объём программы по Холстеду ($V$).
3. **Метрики связности и сцепления (Coupling & Cohesion):** внешнее сцепление (Fan-Out), индекс модульной связности (Cohesion, %), индекс поддерживаемости SEI (Maintainability Index, MI).
4. **Метрики покрытия и надёжности (Coverage):** процент покрытия независимых базисных путей тестовыми сценариями.

---

## 2. ПРОВЕДЕНИЕ ИНСПЕКЦИИ КОДА НА СООТВЕТСТВИЕ СТАНДАРТАМ

Первичная инспекция исходного модуля выявила **${totalBeforeFindings} несоответствий** стандартам кодирования (включая **${beforeFindings.length}** автоматических и **${manualFindings.length}** замечаний ручной ревизии):
- Нарушение принципа единственной ответственности: длина основной функции — **${beforeMetrics.maxFunctionLength} строк**.
- Цикломатическая сложность исходного кода — **${beforeMetrics.maxCyclomaticComplexity}** (порог ≤ 10), глубина вложенности — **${beforeMetrics.maxNestingDepth}** уровня.
- Использование устаревшего объявления \`var\`, нестрогих сравнений \`==\`, «магических чисел» (**${beforeMetrics.magicNumbersCount} шт.**) и отсутствие явной валидации входных данных.
- Отсутствие документирующих JSDoc-комментариев.

Подробный перечень дефектов с указанием номеров строк и ссылок на правила приведён в **Протоколе инспекции кода**.

---

## 3. ОПТИМИЗАЦИЯ КОДА И СРАВНИТЕЛЬНЫЙ АНАЛИЗ МЕТРИК (ДО И ПОСЛЕ)

В рамках рефакторинга выполнены следующие инженерные преобразования:
1. Декомпозиция монолита: количество функций изменилось с **${beforeMetrics.functionCount}** до **${afterMetrics.functionCount}** с чётким разделением ответственности.
2. Замена глубоко вложенных условных конструкций на паттерн раннего возврата (**Guard Clauses**).
3. Вынесение числовых коэффициентов в именованные константы верхнего уровня.
4. Переход на строгое сравнение (\`===\`), \`const\`/\`let\` и явный выброс информативных исключений при некорректных входных данных.
5. Документирование интерфейсов в формате JSDoc (плотность комментариев доведена до **${afterMetrics.commentDensityPercent}%**).

**Ключевые результаты оптимизации:**
- Максимальная цикломатическая сложность ${describeMetricChange(beforeMetrics.maxCyclomaticComplexity, afterMetrics.maxCyclomaticComplexity, '', { lower: 'снижена', higher: 'увеличилась', equal: 'сохранилась без изменений' })}.
- Максимальная глубина вложенности ${describeMetricChange(beforeMetrics.maxNestingDepth, afterMetrics.maxNestingDepth, 'уровней', { lower: 'уменьшена', higher: 'увеличилась', equal: 'сохранилась без изменений' })}.
- Индекс поддерживаемости (MI) ${describeMetricChange(beforeMetrics.maintainabilityIndex, afterMetrics.maintainabilityIndex, 'баллов', { lower: 'снизился', higher: 'повысился', equal: 'остался без изменений' })}.
- Индекс связности ${describeMetricChange(beforeMetrics.cohesionPercent, afterMetrics.cohesionPercent, '%', { lower: 'снизился', higher: 'вырос', equal: 'остался без изменений' }).replace(/\*\*%|\*\* %/g, '**%')}.
- Количество нарушений стандартов кодирования ${describeMetricChange(totalBeforeFindings, afterFindings.length, '', { lower: 'сократилось', higher: 'увеличилось', equal: 'осталось без изменений' })}.

---

## 4. РАЗРАБОТКА ТЕСТОВЫХ СЦЕНАРИЕВ И ОЦЕНКА ПОКРЫТИЯ

Для верификации корректности бизнес-логики после рефакторинга разработано **${scenarios.length} тестовых сценариев**, охватывающих позитивные потоки, граничные значения и обработку ошибочных входных данных.

При прогоне тестового набора в среде исполнения на исходной версии пройдено **${passedBefore} из ${scenarios.length}** сценариев, а на оптимизированной версии — **${passedAfter} из ${scenarios.length}** сценариев. Оценка покрытия независимых путей ${describeMetricChange(coverageBefore, coverageAfter, '%', { lower: 'снизилась', higher: 'возросла', equal: 'осталась без изменений' }).replace(/\*\*\s*%/g, '%**')} за счёт декомпозиции и изоляции чистых функций.

---

## 5. РЕКОМЕНДАЦИИ ПО ДАЛЬНЕЙШЕМУ УЛУЧШЕНИЮ КОДА

1. Внедрить автоматический запуск статического анализатора (ESLint + метрики сложности) в pre-commit хук Git и CI-пайплайн.
2. Установить жёсткий порог качества (Quality Gate): цикломатическая сложность функции $\le 8$, глубина вложенности $\le 3$, покрытие критической логики тестами $\ge 85\%$.
3. При расширении правил расчёта применять таблицу стратегий (Strategy Map) вместо условных конструкций \`if/else\`.

---

## ЗАКЛЮЧЕНИЕ

Поставленная цель достигнута в полном объёме: разработано веб-приложение «МетрикаКод» с автоматизированным анализатором метрик и инспектором кода, выполнена оптимизация программного модуля, подтверждённая количественным ростом индекса поддерживаемости и прохождением тестовых сценариев, а также сформирован полный комплект документации и Git-репозиторий.

---

## СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ

1. ГОСТ Р ИСО/МЭК 25010-2015. Информационные технологии. Системная и программная инженерия. Требования и оценка качества систем и программного обеспечения (SQuaRE).
2. McCabe T. J. A Complexity Measure // IEEE Transactions on Software Engineering. 1976.
3. Мартин Р. Чистый код: создание, анализ и рефакторинг. — СПб.: Питер, 2023.
4. Фаулер М. Рефакторинг: улучшение проекта существующего кода. — СПб.: Символ-Плюс, 2022.
`;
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
