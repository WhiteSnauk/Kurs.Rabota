import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  GitCompare,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { computeSideBySideDiff } from '../analysis/diffEngine';
import {
  buildTargetedRecommendations,
  generateRecommendationCompliantCode,
} from '../analysis/refactoringEngine';
import { CodeMetrics, InspectionFinding } from '../analysis/types';

interface RecommendationsViewProps {
  analyzedBeforeCode: string;
  preferredBeforeCode: string;
  preferredAfterCode: string;
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  beforeFindings: InspectionFinding[];
  afterFindings: InspectionFinding[];
  lastAnalyzedAt: string;
  onApplyRecommendedCode: (code: string) => void;
  onExportPdf: (overrideCode?: string, appliedTransformations?: string[]) => Promise<void>;
  isExportingPdf: boolean;
  pdfStatusMsg: string | null;
}

export const RecommendationsView: React.FC<RecommendationsViewProps> = ({
  analyzedBeforeCode,
  preferredBeforeCode,
  preferredAfterCode,
  beforeMetrics,
  afterMetrics,
  beforeFindings,
  afterFindings,
  lastAnalyzedAt,
  onApplyRecommendedCode,
  onExportPdf,
  isExportingPdf,
  pdfStatusMsg,
}) => {
  const [previewTab, setPreviewTab] = useState<'code' | 'diff'>('code');
  const [copiedCode, setCopiedCode] = useState(false);

  const recommendations = useMemo(
    () =>
      buildTargetedRecommendations(
        beforeMetrics,
        beforeFindings,
        afterMetrics,
        afterFindings
      ),
    [beforeMetrics, beforeFindings, afterMetrics, afterFindings]
  );

  const refactoredResult = useMemo(
    () =>
      generateRecommendationCompliantCode(
        analyzedBeforeCode,
        preferredAfterCode,
        preferredBeforeCode
      ),
    [analyzedBeforeCode, preferredAfterCode, preferredBeforeCode]
  );

  const diffPreview = useMemo(
    () => computeSideBySideDiff(analyzedBeforeCode, refactoredResult.code),
    [analyzedBeforeCode, refactoredResult.code]
  );

  const inspectedFnList =
    beforeMetrics.functions.length > 0
      ? beforeMetrics.functions.map((f) => `${f.name}()`).join(', ')
      : 'глобальный скрипт';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(refactoredResult.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Контроль порогов приёмки кода (Quality Gate)
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Последняя проверка кода: {lastAnalyzedAt} · Функции: {inspectedFnList}
          </span>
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

      {/* Dynamic Recommendations Targeted at Recently Checked Code */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Адресные рекомендации по улучшению проверенного кода
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Автоматически сформированы после анализа модуля ({inspectedFnList}) с привязкой к конкретным строкам и функциям
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Рекомендаций: {recommendations.length}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {recommendations.map((rec) => (
            <article
              key={rec.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-blue-700">{rec.index}</span>
                    <span className="font-mono text-slate-600">{rec.ruleId}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      rec.resolvedInAfter ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {rec.resolvedInAfter ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Устранено в Версии 2
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Требует исправления
                      </>
                    )}
                  </span>
                </div>

                <p className="text-[11px] font-medium text-slate-500">{rec.competency}</p>

                <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                  {rec.title}
                </h3>

                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 break-words">
                  Объект в коде: {rec.targetLocation}
                </div>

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

      {/* Complete Recommendation-Compliant Code Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Код, изменённый полностью в соответствии с рекомендациями
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              MI: {beforeMetrics.maintainabilityIndex} → {refactoredResult.metrics.maintainabilityIndex} · McCabe max: {beforeMetrics.maxCyclomaticComplexity} → {refactoredResult.metrics.maxCyclomaticComplexity} · Нарушений: {beforeFindings.length} → {refactoredResult.findings.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewTab('code')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  previewTab === 'code'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Итоговый код
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('diff')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  previewTab === 'diff'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" />
                Diff изменений
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedCode ? 'Скопировано' : 'Копировать код'}
            </button>

            <button
              type="button"
              onClick={() => onApplyRecommendedCode(refactoredResult.code)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Подставить в Версию 2
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() =>
                onExportPdf(refactoredResult.code, refactoredResult.appliedTransformations)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
            >
              {isExportingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Генерация PDF...
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" />
                  Скачать PDF (код + инспекция)
                </>
              )}
            </button>
          </div>
        </div>

        {pdfStatusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2 text-xs font-medium text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{pdfStatusMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-4 p-5 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 space-y-3">
            <h3 className="text-xs font-semibold text-slate-800">
              Применённые изменения ({refactoredResult.appliedTransformations.length})
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-700">
              {refactoredResult.appliedTransformations.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-8 bg-slate-900 text-slate-100 h-[400px] overflow-auto font-mono text-xs leading-[1.6]">
            {previewTab === 'code' ? (
              <div className="flex min-w-max">
                <div
                  aria-hidden="true"
                  className="select-none py-4 px-3 text-right text-[11px] text-slate-500 bg-slate-950/40 border-r border-slate-800 tabular-nums shrink-0"
                >
                  {refactoredResult.code.split('\n').map((_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>
                <pre className="p-4 whitespace-pre text-slate-100 flex-1">
                  {refactoredResult.code}
                </pre>
              </div>
            ) : (
              <div className="min-w-max">
                {diffPreview.rows.map((row, idx) => {
                  const leftBg =
                    row.kind === 'removed'
                      ? 'bg-rose-500/20 border-l-2 border-rose-500'
                      : row.kind === 'modified'
                      ? 'bg-amber-500/15 border-l-2 border-amber-400'
                      : row.kind === 'added'
                      ? 'bg-slate-950/80 border-l-2 border-slate-800'
                      : 'border-l-2 border-transparent';
                  const rightBg =
                    row.kind === 'added'
                      ? 'bg-emerald-500/20 border-l-2 border-emerald-500'
                      : row.kind === 'modified'
                      ? 'bg-emerald-500/15 border-l-2 border-emerald-400'
                      : row.kind === 'removed'
                      ? 'bg-slate-950/80 border-l-2 border-slate-800'
                      : 'border-l-2 border-transparent';
                  return (
                    <div key={idx} className="grid grid-cols-2 divide-x divide-slate-800">
                      <div className={`flex items-stretch ${leftBg}`}>
                        <span className="w-10 shrink-0 text-right pr-2 py-0.5 text-[11px] text-slate-400 bg-slate-950/50 border-r border-slate-800 tabular-nums">
                          {row.leftLineNumber ?? ''}
                        </span>
                        <span
                          className={`w-5 shrink-0 text-center py-0.5 font-bold ${
                            row.kind === 'removed'
                              ? 'text-rose-300'
                              : row.kind === 'modified'
                              ? 'text-amber-300'
                              : 'text-slate-600'
                          }`}
                        >
                          {row.kind === 'removed' ? '−' : row.kind === 'modified' ? '~' : ' '}
                        </span>
                        <span className="px-2 py-0.5 whitespace-pre text-slate-200">
                          {row.kind === 'added' ? ' ' : row.leftText || ' '}
                        </span>
                      </div>
                      <div className={`flex items-stretch ${rightBg}`}>
                        <span className="w-10 shrink-0 text-right pr-2 py-0.5 text-[11px] text-slate-400 bg-slate-950/50 border-r border-slate-800 tabular-nums">
                          {row.rightLineNumber ?? ''}
                        </span>
                        <span
                          className={`w-5 shrink-0 text-center py-0.5 font-bold ${
                            row.kind === 'added' || row.kind === 'modified'
                              ? 'text-emerald-300'
                              : 'text-slate-600'
                          }`}
                        >
                          {row.kind === 'added' ? '+' : row.kind === 'modified' ? '~' : ' '}
                        </span>
                        <span className="px-2 py-0.5 whitespace-pre text-slate-100">
                          {row.kind === 'removed' ? ' ' : row.rightText || ' '}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
    </div>
  );
};
