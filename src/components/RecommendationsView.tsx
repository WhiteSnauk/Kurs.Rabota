import React from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { CodeMetrics, InspectionFinding } from '../analysis/types';

interface RecommendationsViewProps {
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  beforeFindings: InspectionFinding[];
  afterFindings: InspectionFinding[];
}

export const RecommendationsView: React.FC<RecommendationsViewProps> = ({
  beforeMetrics,
  afterMetrics,
  beforeFindings,
  afterFindings,
}) => {
  const recommendations = [
    {
      index: '01.',
      competency: 'ПК 2.1 · Архитектура и проектирование модулей',
      title: 'Декомпозиция монолитных функций по принципу единственной ответственности (SRP)',
      rationale: `В исходном модуле максимальная длина функции составляла ${beforeMetrics.maxFunctionLength} строк при цикломатической сложности ${beforeMetrics.maxCyclomaticComplexity}. После выделения ${afterMetrics.functionCount} специализированных функций сложность снизилась до ${afterMetrics.maxCyclomaticComplexity}.`,
      action:
        'Ограничить размер любой функции 25–30 строками и выделять независимые этапы расчёта (валидация, скидки, доставка/комиссия) в чистые функции без побочных эффектов.',
      gate: 'Длина функции ≤ 30 строк · Макс. сложность McCabe ≤ 10',
    },
    {
      index: '02.',
      competency: 'ПК 2.4 · Инспектирование и снижение когнитивной сложности',
      title: 'Устранение глубокой вложенности паттерном Guard Clauses (ранние возвраты)',
      rationale: `Максимальная глубина вложенности уменьшена с ${beforeMetrics.maxNestingDepth} до ${afterMetrics.maxNestingDepth} уровней, когнитивная сложность снизилась с ${beforeMetrics.cognitiveComplexity} до ${afterMetrics.cognitiveComplexity} баллов.`,
      action:
        'Проверять ошибочные и граничные условия в начале функции с немедленным выбросом исключения или возвратом результата, избегая цепочек вложенных блоков if/else.',
      gate: 'Глубина вложенности ≤ 3 уровней · Когнитивная сложность ≤ 15',
    },
    {
      index: '03.',
      competency: 'ПК 2.5 · Сопровождение и стандартизация кодирования',
      title: 'Устранение «магических чисел» и нестрогих сравнений в бизнес-логике',
      rationale: `Число неименованных числовых литералов сокращено с ${beforeMetrics.magicNumbersCount} до ${afterMetrics.magicNumbersCount}. Общее число нарушений стандарта снизилось с ${beforeFindings.length} до ${afterFindings.length}.`,
      action:
        'Выносить ставки, пороги и коэффициенты в именованные константы верхнего уровня (SCREAMING_SNAKE_CASE), применять строгое равенство === и const вместо var.',
      gate: '0 использований var / == · 0 магических чисел в формулах',
    },
    {
      index: '04.',
      competency: 'ПК 2.4 / ПК 2.5 · Надёжность и тестопригодность',
      title: 'Явная валидация входных данных вместо подавления ошибок в блоке catch',
      rationale:
        'Тихий возврат null при некорректных аргументах маскирует сбои и усложняет диагностику. Явные исключения позволяют формализовать негативные тестовые сценарии.',
      action:
        'Проверять типы, пустые коллекции и границы числовых параметров на входе модуля; документировать контракты функций с помощью JSDoc (@param, @returns, @throws).',
      gate: 'Индекс поддерживаемости (MI) ≥ 65 · JSDoc у 100% публичных функций',
    },
  ];

  const competencyMatrix = [
    {
      code: 'ПК 2.1',
      title: 'Разработка программных модулей и выбор метрик качества',
      evidence:
        'Выполнены анализ требований модели ISO/IEC 25010, отбор 4 групп метрик (размер, сложность, связность, покрытие) и декомпозиция кода.',
    },
    {
      code: 'ПК 2.4',
      title: 'Оценка качества, инспектирование и тестирование ПО',
      evidence:
        'Проведена автоматическая и ручная инспекция по 10 правилам, выполнены замеры до/после и прогнана матрица тестовых сценариев.',
    },
    {
      code: 'ПК 2.5',
      title: 'Сопровождение, оптимизация и документирование кода',
      evidence:
        'Проведён рефакторинг с ростом MI и индекса связности, оформлены рекомендации, протокол, пояснительная записка и Git-история.',
    },
  ];

  const qualityGates = [
    {
      label: 'Цикломатическая сложность функции',
      target: '≤ 10',
      actual: String(afterMetrics.maxCyclomaticComplexity),
      passed: afterMetrics.maxCyclomaticComplexity <= 10,
    },
    {
      label: 'Максимальная глубина вложенности',
      target: '≤ 3',
      actual: String(afterMetrics.maxNestingDepth),
      passed: afterMetrics.maxNestingDepth <= 3,
    },
    {
      label: 'Индекс поддерживаемости (MI)',
      target: '≥ 65',
      actual: String(afterMetrics.maintainabilityIndex),
      passed: afterMetrics.maintainabilityIndex >= 65,
    },
    {
      label: 'Критические дефекты инспекции',
      target: '0',
      actual: String(afterFindings.filter((f) => f.severity === 'Критический').length),
      passed: afterFindings.filter((f) => f.severity === 'Критический').length === 0,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Quality Gate Verification Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldCheck className="w-4 h-4 text-blue-700" />
          Контроль порогов приёмки кода (Quality Gate)
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {qualityGates.map((gate) => (
            <div key={gate.label} className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{gate.label}</p>
              <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
                <span className="text-xl font-bold text-slate-900">{gate.actual}</span>
                <span
                  className={`text-xs font-semibold ${
                    gate.passed ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  норма {gate.target} · {gate.passed ? 'Пройден' : 'Проверить'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Competency Alignment Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Соответствие работы профессиональным компетенциям (ПК 2.1, ПК 2.4, ПК 2.5)
        </h2>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          {competencyMatrix.map((item) => (
            <div key={item.code} className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 font-mono">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {item.code}
              </div>
              <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{item.evidence}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Actionable Recommendations */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Рекомендации по улучшению качества кода
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Сформировано на основе реальных замеров метрик и выявленных отклонений от стандартов кодирования
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {recommendations.map((rec) => (
            <article
              key={rec.index}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-700">{rec.index}</span>
                  <span>{rec.competency}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                  {rec.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{rec.rationale}</p>
                <div className="pt-1 flex items-start gap-2 text-xs text-slate-800">
                  <ArrowRight className="w-3.5 h-3.5 text-blue-700 mt-0.5 shrink-0" />
                  <span>{rec.action}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs font-mono text-slate-600">
                Порог контроля: {rec.gate}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
