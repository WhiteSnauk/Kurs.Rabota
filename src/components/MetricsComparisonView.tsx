import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { CaseStudyPreset, CodeMetrics, MetricDelta } from '../analysis/types';
import { AnalysisStatusBanner } from './AnalysisStatusBanner';
import { QualityCharts } from './QualityCharts';

interface MetricsComparisonViewProps {
  presets: CaseStudyPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  beforeCode: string;
  afterCode: string;
  onBeforeCodeChange: (code: string) => void;
  onAfterCodeChange: (code: string) => void;
  onRunAnalysis: () => void;
  onResetPreset: () => void;
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  deltas: MetricDelta[];
  beforeFindingsCount: number;
  afterFindingsCount: number;
  lastAnalyzedAt: string;
  isAnalyzing: boolean;
  analysisStage: string;
  analysisProgress: number;
  analysisCompletionMsg: string | null;
}

interface CodePanelProps {
  id: string;
  title: string;
  fileLabel: string;
  metaLine: string;
  code: string;
  onChange: (val: string) => void;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  ariaLabel: string;
}

const IdeCodePanel: React.FC<CodePanelProps> = ({
  id,
  title,
  fileLabel,
  metaLine,
  code,
  onChange,
  onUpload,
  fileInputRef,
  ariaLabel,
}) => {
  const [copied, setCopied] = useState(false);
  const lineCount = Math.max(1, code.split('\n').length);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold text-slate-100 truncate">{title}</h3>
            <span className="text-[11px] font-mono text-slate-400">{fileLabel}</span>
          </div>
          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">{metaLine}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label={`Скопировать ${fileLabel}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Скопировано' : 'Копировать'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".js,.ts,.jsx,.tsx,.txt"
            className="hidden"
            onChange={onUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Загрузить файл
          </button>
        </div>
      </div>

      <label htmlFor={id} className="sr-only">
        {ariaLabel}
      </label>
      <div className="flex flex-1 min-h-[340px] max-h-[460px] overflow-auto bg-slate-900">
        <div
          aria-hidden="true"
          className="select-none py-4 px-3 text-right font-mono text-[11px] leading-[1.6] text-slate-500 bg-slate-950/40 border-r border-slate-800 tabular-nums"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          id={id}
          value={code}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          rows={Math.max(16, lineCount)}
          className="w-full flex-1 p-4 font-mono text-xs leading-[1.6] text-slate-100 bg-transparent focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 resize-none overflow-hidden"
        />
      </div>
    </div>
  );
};

export const MetricsComparisonView: React.FC<MetricsComparisonViewProps> = ({
  presets,
  activePresetId,
  onSelectPreset,
  beforeCode,
  afterCode,
  onBeforeCodeChange,
  onAfterCodeChange,
  onRunAnalysis,
  onResetPreset,
  beforeMetrics,
  afterMetrics,
  deltas,
  beforeFindingsCount,
  afterFindingsCount,
  lastAnalyzedAt,
  isAnalyzing,
  analysisStage,
  analysisProgress,
  analysisCompletionMsg,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('Все');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const beforeFileRef = useRef<HTMLInputElement>(null);
  const afterFileRef = useRef<HTMLInputElement>(null);

  const categories = ['Все', 'Сложность', 'Сопровождаемость', 'Связность', 'Размер'];
  const filteredDeltas =
    categoryFilter === 'Все'
      ? deltas
      : deltas.filter((d) => d.category === categoryFilter);

  const handleFileUpload = (
    event: React.ChangeEvent<HTMLInputElement>,
    target: 'before' | 'after'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setUploadError('Файл превышает допустимый размер 512 КБ.');
      return;
    }
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (target === 'before') {
        onBeforeCodeChange(content);
      } else {
        onAfterCodeChange(content);
      }
    };
    reader.readAsText(file, 'utf-8');
    event.target.value = '';
  };

  const complexityDropPercent =
    beforeMetrics.maxCyclomaticComplexity > 0
      ? Math.round(
          ((beforeMetrics.maxCyclomaticComplexity - afterMetrics.maxCyclomaticComplexity) /
            beforeMetrics.maxCyclomaticComplexity) *
            100
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="preset-select"
              className="block text-xs font-medium text-slate-500"
            >
              Исследуемый программный модуль (объект оценки качества)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <select
                id="preset-select"
                disabled={isAnalyzing}
                value={activePresetId}
                onChange={(e) => onSelectPreset(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={onResetPreset}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              Сбросить пример
            </button>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={onRunAnalysis}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-75"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Выполняется анализ...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Запустить анализ
                </>
              )}
            </button>
          </div>
        </div>

        {uploadError && (
          <p role="alert" className="mt-3 text-sm text-red-700 font-medium">
            {uploadError}
          </p>
        )}
      </section>

      {/* Explicit Loading / Completion Feedback Banner */}
      <AnalysisStatusBanner
        isLoading={isAnalyzing}
        loadingStage={analysisStage}
        progressPercent={analysisProgress}
        completionMessage={analysisCompletionMsg}
        timestampLabel={lastAnalyzedAt}
      />

      {/* 4-Column KPI Summary Strip */}
      <section aria-label="Ключевые показатели до и после оптимизации">
        {isAnalyzing ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse space-y-3"
              >
                <div className="h-3.5 w-36 bg-slate-200 rounded" />
                <div className="h-7 w-28 bg-slate-200 rounded" />
                <div className="h-3 w-32 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Макс. сложность McCabe</p>
              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-900">
                  {beforeMetrics.maxCyclomaticComplexity} → {afterMetrics.maxCyclomaticComplexity}
                </span>
                <span className="text-xs font-semibold text-emerald-700">
                  {complexityDropPercent >= 0
                    ? `−${complexityDropPercent}%`
                    : `+${Math.abs(complexityDropPercent)}%`}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Порог стандарта: ≤ 10 ед.</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Глубина вложенности блоков</p>
              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-900">
                  {beforeMetrics.maxNestingDepth} → {afterMetrics.maxNestingDepth}
                </span>
                <span className="text-xs font-medium text-slate-600">уровней</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Порог Clean Code: ≤ 3 уровней</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Индекс поддерживаемости (MI)</p>
              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-900">
                  {beforeMetrics.maintainabilityIndex} → {afterMetrics.maintainabilityIndex}
                </span>
                <span className="text-xs font-semibold text-emerald-700">из 100</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Высокая сопровождаемость: ≥ 65</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Нарушений стандартов кода</p>
              <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-900">
                  {beforeFindingsCount} → {afterFindingsCount}
                </span>
                <span className="text-xs font-medium text-slate-600">замечаний</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Проверка по 10 правилам ISO / ESLint</p>
            </div>
          </div>
        )}
      </section>

      {/* Visual Data Charts */}
      <QualityCharts
        beforeMetrics={beforeMetrics}
        afterMetrics={afterMetrics}
        beforeFindingsCount={beforeFindingsCount}
        afterFindingsCount={afterFindingsCount}
        isLoading={isAnalyzing}
      />

      {/* Comparative Metrics Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Сравнительная таблица метрик качества (До и После оптимизации)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Автоматический расчёт по исходному тексту модуля · размер, сложность, связность и сопровождаемость
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Метрика качества</th>
                <th className="py-3 px-3">Группа</th>
                <th className="py-3 px-3 text-right">До</th>
                <th className="py-3 px-3 text-right">После</th>
                <th className="py-3 px-3 text-right">Изменение (Δ)</th>
                <th className="py-3 px-3">Норматив</th>
                <th className="py-3 px-4">Оценка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {isAnalyzing
                ? [1, 2, 3, 4, 5, 6].map((rowIdx) => (
                    <tr key={rowIdx} className="animate-pulse">
                      <td className="py-3 px-4">
                        <div className="h-3.5 w-52 bg-slate-200 rounded" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="h-3 w-20 bg-slate-100 rounded" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="h-3 w-12 ml-auto bg-slate-200 rounded" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="h-3 w-12 ml-auto bg-slate-200 rounded" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="h-3 w-16 ml-auto bg-slate-100 rounded" />
                      </td>
                      <td className="py-3 px-3">
                        <div className="h-3 w-14 bg-slate-100 rounded" />
                      </td>
                      <td className="py-3 px-4">
                        <div className="h-3 w-20 bg-slate-200 rounded" />
                      </td>
                    </tr>
                  ))
                : filteredDeltas.map((row) => {
                    const diffStr = row.diff > 0 ? `+${row.diff}` : String(row.diff);
                    const pctStr =
                      row.percentChange > 0
                        ? `+${row.percentChange}%`
                        : `${row.percentChange}%`;

                    return (
                      <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-medium text-slate-900">{row.label}</td>
                        <td className="py-3 px-3 text-xs text-slate-500">{row.category}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.before} <span className="text-xs text-slate-400">{row.unit}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {row.after}{' '}
                          <span className="text-xs font-normal text-slate-400">{row.unit}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              row.improved ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {row.diff < 0 ? (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            ) : row.diff > 0 ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : null}
                            {diffStr} ({pctStr})
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600">
                          {row.normThreshold}
                        </td>
                        <td className="py-3 px-4">
                          {row.improved ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Улучшено
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Проверить
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Side-by-side Dark IDE Code Editors */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <IdeCodePanel
          id="before-code-editor"
          title="Версия 1. Исходный код (до оптимизации)"
          fileLabel="legacy_module.js"
          metaLine={`${beforeMetrics.sloc} SLOC · ${beforeMetrics.functionCount} функц. · McCabe max ${beforeMetrics.maxCyclomaticComplexity}`}
          code={beforeCode}
          onChange={onBeforeCodeChange}
          onUpload={(e) => handleFileUpload(e, 'before')}
          fileInputRef={beforeFileRef}
          ariaLabel="Исходный код до оптимизации"
        />

        <IdeCodePanel
          id="after-code-editor"
          title="Версия 2. Оптимизированный код"
          fileLabel="optimized_module.js"
          metaLine={`${afterMetrics.sloc} SLOC · ${afterMetrics.functionCount} функц. · McCabe max ${afterMetrics.maxCyclomaticComplexity}`}
          code={afterCode}
          onChange={onAfterCodeChange}
          onUpload={(e) => handleFileUpload(e, 'after')}
          fileInputRef={afterFileRef}
          ariaLabel="Оптимизированный код после рефакторинга"
        />
      </section>

      {/* Function-Level Decomposition Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Декомпозиция по функциям после оптимизации
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Проверка соблюдения принципа единственной ответственности и порогов сложности по каждой функции
          </p>
        </div>
        {afterMetrics.functions.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            В оптимизированной версии не распознаны именованные функции. Проверьте синтаксис объявления функций.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Функция</th>
                  <th className="py-3 px-3 text-right">Строки</th>
                  <th className="py-3 px-3 text-right">Параметры</th>
                  <th className="py-3 px-3 text-right">Сложность McCabe</th>
                  <th className="py-3 px-3 text-right">Когнитивная</th>
                  <th className="py-3 px-3 text-right">Вложенность</th>
                  <th className="py-3 px-4">Документация JSDoc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {afterMetrics.functions.map((fn) => (
                  <tr key={`${fn.name}-${fn.startLine}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900">
                      {fn.name}{' '}
                      <span className="text-slate-400">
                        (стр. {fn.startLine}–{fn.endLine})
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {fn.linesCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {fn.paramsCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {fn.cyclomaticComplexity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {fn.cognitiveComplexity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {fn.maxNestingDepth}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {fn.hasDocComment ? (
                        <span className="text-emerald-700 font-medium">Присутствует</span>
                      ) : (
                        <span className="text-amber-700 font-medium">Отсутствует</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
