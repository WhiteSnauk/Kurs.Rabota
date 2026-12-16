import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  FileDown,
  GitCompare,
  Link2,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Unlink2,
  Upload,
} from 'lucide-react';
import { computeSideBySideDiff } from '../analysis/diffEngine';
import { generateRecommendationCompliantCode } from '../analysis/refactoringEngine';
import { CaseStudyPreset, CodeMetrics, MetricDelta } from '../analysis/types';
import { AnalysisStatusBanner } from './AnalysisStatusBanner';
import { QualityCharts } from './QualityCharts';

type CodeViewMode = 'editor' | 'diff' | 'recommended';

interface MetricsComparisonViewProps {
  presets: CaseStudyPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  beforeCode: string;
  afterCode: string;
  analyzedBeforeCode: string;
  analyzedAfterCode: string;
  preferredBeforeCode: string;
  preferredAfterCode: string;
  onBeforeCodeChange: (code: string) => void;
  onAfterCodeChange: (code: string) => void;
  onApplyRecommendedCode: (code: string) => void;
  onRunAnalysis: () => void;
  onResetPreset: () => void;
  onExportPdf: (overrideCode?: string, appliedTransformations?: string[]) => Promise<void>;
  isExportingPdf: boolean;
  pdfStatusMsg: string | null;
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
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScrollContainer: () => void;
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
  scrollContainerRef,
  onScrollContainer,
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
      <div
        ref={scrollContainerRef}
        onScroll={onScrollContainer}
        className="flex flex-1 h-[400px] overflow-auto bg-slate-900"
      >
        <div
          aria-hidden="true"
          className="select-none py-4 px-3 text-right font-mono text-[11px] leading-[1.6] text-slate-500 bg-slate-950/40 border-r border-slate-800 tabular-nums shrink-0"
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
          rows={Math.max(18, lineCount)}
          className="w-full min-w-[460px] flex-1 p-4 font-mono text-xs leading-[1.6] text-slate-100 bg-transparent focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 resize-none overflow-hidden"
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
  analyzedBeforeCode,
  analyzedAfterCode,
  preferredBeforeCode,
  preferredAfterCode,
  onBeforeCodeChange,
  onAfterCodeChange,
  onApplyRecommendedCode,
  onRunAnalysis,
  onResetPreset,
  onExportPdf,
  isExportingPdf,
  pdfStatusMsg,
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
  const [codeViewMode, setCodeViewMode] = useState<CodeViewMode>('editor');
  const [syncScroll, setSyncScroll] = useState<boolean>(true);
  const [onlyChangesDiff, setOnlyChangesDiff] = useState<boolean>(false);
  const [copiedRecommended, setCopiedRecommended] = useState<boolean>(false);

  const beforeFileRef = useRef<HTMLInputElement>(null);
  const afterFileRef = useRef<HTMLInputElement>(null);
  const leftEditorScrollRef = useRef<HTMLDivElement>(null);
  const rightEditorScrollRef = useRef<HTMLDivElement>(null);
  const leftDiffScrollRef = useRef<HTMLDivElement>(null);
  const rightDiffScrollRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef<boolean>(false);

  const syncScrollPane = (
    source: HTMLDivElement | null,
    target: HTMLDivElement | null,
    proportionalVertical = false
  ) => {
    if (!syncScroll || !source || !target || syncingRef.current) return;
    syncingRef.current = true;

    const sourceMaxTop = Math.max(1, source.scrollHeight - source.clientHeight);
    const targetMaxTop = Math.max(0, target.scrollHeight - target.clientHeight);

    if (proportionalVertical && sourceMaxTop > 1 && targetMaxTop > 0) {
      const ratio = source.scrollTop / sourceMaxTop;
      target.scrollTop = Math.round(ratio * targetMaxTop);
    } else {
      target.scrollTop = Math.min(source.scrollTop, targetMaxTop);
    }

    target.scrollLeft = source.scrollLeft;

    window.requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  const diffResult = useMemo(
    () => computeSideBySideDiff(beforeCode, afterCode),
    [beforeCode, afterCode]
  );

  const visibleDiffRows = useMemo(
    () => (onlyChangesDiff ? diffResult.rows.filter((r) => r.kind !== 'unchanged') : diffResult.rows),
    [diffResult.rows, onlyChangesDiff]
  );

  const recommendedResult = useMemo(
    () =>
      generateRecommendationCompliantCode(
        analyzedBeforeCode,
        preferredAfterCode,
        preferredBeforeCode
      ),
    [analyzedBeforeCode, preferredAfterCode, preferredBeforeCode]
  );

  const handleCopyRecommended = async () => {
    try {
      await navigator.clipboard.writeText(recommendedResult.code);
      setCopiedRecommended(true);
      setTimeout(() => setCopiedRecommended(false), 1800);
    } catch {
      setCopiedRecommended(false);
    }
  };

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

      {/* Code Comparison Workspace: Synchronized Editors / Side-by-Side Diff View / Recommendation-Compliant Code */}
      <section className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            <button
              type="button"
              onClick={() => setCodeViewMode('editor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                codeViewMode === 'editor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Редактор (До / После)
            </button>
            <button
              type="button"
              onClick={() => setCodeViewMode('diff')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                codeViewMode === 'diff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              Diff View
            </button>
            <button
              type="button"
              onClick={() => setCodeViewMode('recommended')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                codeViewMode === 'recommended'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Код по рекомендациям
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {codeViewMode !== 'recommended' && (
              <button
                type="button"
                aria-pressed={syncScroll}
                onClick={() => setSyncScroll((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  syncScroll
                    ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {syncScroll ? (
                  <Link2 className="w-3.5 h-3.5 text-blue-700" />
                ) : (
                  <Unlink2 className="w-3.5 h-3.5 text-slate-500" />
                )}
                Синхронная прокрутка: {syncScroll ? 'вкл' : 'выкл'}
              </button>
            )}

            {codeViewMode === 'diff' && (
              <button
                type="button"
                aria-pressed={onlyChangesDiff}
                onClick={() => setOnlyChangesDiff((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyChangesDiff
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {onlyChangesDiff ? 'Показать весь файл' : 'Только различия'}
              </button>
            )}

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() =>
                onExportPdf(
                  codeViewMode === 'recommended' ? recommendedResult.code : undefined,
                  codeViewMode === 'recommended'
                    ? recommendedResult.appliedTransformations
                    : undefined
                )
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
                  Экспорт кода и инспекции в PDF
                </>
              )}
            </button>
          </div>
        </div>

        {pdfStatusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs font-medium text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{pdfStatusMsg}</span>
          </div>
        )}

        {codeViewMode === 'editor' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
            <IdeCodePanel
              id="before-code-editor"
              title="Версия 1. Исходный код (до оптимизации)"
              fileLabel="legacy_module.js"
              metaLine={`${beforeMetrics.sloc} SLOC · ${beforeMetrics.functionCount} функц. · McCabe max ${beforeMetrics.maxCyclomaticComplexity}`}
              code={beforeCode}
              onChange={onBeforeCodeChange}
              onUpload={(e) => handleFileUpload(e, 'before')}
              fileInputRef={beforeFileRef}
              scrollContainerRef={leftEditorScrollRef}
              onScrollContainer={() =>
                syncScrollPane(leftEditorScrollRef.current, rightEditorScrollRef.current, true)
              }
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
              scrollContainerRef={rightEditorScrollRef}
              onScrollContainer={() =>
                syncScrollPane(rightEditorScrollRef.current, leftEditorScrollRef.current, true)
              }
              ariaLabel="Оптимизированный код после рефакторинга"
            />
          </div>
        )}

        {codeViewMode === 'diff' && (
          <div
            data-testid="diff-view-container"
            className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-100">
                  Построчное сравнение (Diff View)
                </span>
                <span className="font-mono tabular-nums text-emerald-400">
                  +{diffResult.addedCount} добавлено
                </span>
                <span className="font-mono tabular-nums text-rose-400">
                  −{diffResult.removedCount} удалено
                </span>
                <span className="font-mono tabular-nums text-amber-300">
                  ~{diffResult.modifiedCount} изменено
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {diffResult.unchangedCount} без изменений
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                {syncScroll
                  ? 'Одновременная прокрутка панелей активна'
                  : 'Независимая прокрутка панелей'}
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-800">
              {/* Left Diff Pane */}
              <div className="min-w-0 flex flex-col">
                <div className="px-4 py-2 bg-slate-950/50 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    Версия 1 · legacy_module.js
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {beforeCode.split('\n').length} строк
                  </span>
                </div>
                <div
                  ref={leftDiffScrollRef}
                  aria-label="Левая панель различий"
                  onScroll={() =>
                    syncScrollPane(leftDiffScrollRef.current, rightDiffScrollRef.current, false)
                  }
                  className="h-[440px] overflow-auto font-mono text-xs leading-[1.6]"
                >
                  <div className="min-w-max">
                    {visibleDiffRows.length === 0 ? (
                      <div className="p-6 text-slate-400">Различий между версиями не обнаружено.</div>
                    ) : (
                      visibleDiffRows.map((row, idx) => {
                        const rowBg =
                          row.kind === 'removed'
                            ? 'bg-rose-500/20 text-rose-100 border-l-2 border-rose-500'
                            : row.kind === 'modified'
                            ? 'bg-amber-500/15 text-amber-100 border-l-2 border-amber-400'
                            : row.kind === 'added'
                            ? 'bg-slate-950/80 text-slate-600 border-l-2 border-slate-800'
                            : 'text-slate-200 border-l-2 border-transparent';
                        const marker =
                          row.kind === 'removed'
                            ? '−'
                            : row.kind === 'modified'
                            ? '~'
                            : ' ';
                        const markerColor =
                          row.kind === 'removed'
                            ? 'text-rose-300 bg-rose-500/15'
                            : row.kind === 'modified'
                            ? 'text-amber-300 bg-amber-500/15'
                            : 'text-slate-600';

                        return (
                          <div key={`l-${idx}`} className={`flex items-stretch ${rowBg}`}>
                            <span className="w-11 shrink-0 select-none text-right pr-2.5 py-0.5 text-[11px] text-slate-400 bg-slate-950/50 border-r border-slate-800 tabular-nums">
                              {row.leftLineNumber ?? ''}
                            </span>
                            <span className={`w-6 shrink-0 select-none text-center py-0.5 font-bold ${markerColor}`}>
                              {marker}
                            </span>
                            <span className="px-2 py-0.5 whitespace-pre">
                              {row.kind === 'added' ? ' ' : row.leftText || ' '}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Right Diff Pane */}
              <div className="min-w-0 flex flex-col">
                <div className="px-4 py-2 bg-slate-950/50 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    Версия 2 · optimized_module.js
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {afterCode.split('\n').length} строк
                  </span>
                </div>
                <div
                  ref={rightDiffScrollRef}
                  aria-label="Правая панель различий"
                  onScroll={() =>
                    syncScrollPane(rightDiffScrollRef.current, leftDiffScrollRef.current, false)
                  }
                  className="h-[440px] overflow-auto font-mono text-xs leading-[1.6]"
                >
                  <div className="min-w-max">
                    {visibleDiffRows.length === 0 ? (
                      <div className="p-6 text-slate-400">Различий между версиями не обнаружено.</div>
                    ) : (
                      visibleDiffRows.map((row, idx) => {
                        const rowBg =
                          row.kind === 'added'
                            ? 'bg-emerald-500/20 text-emerald-100 border-l-2 border-emerald-500'
                            : row.kind === 'modified'
                            ? 'bg-emerald-500/15 text-emerald-100 border-l-2 border-emerald-400'
                            : row.kind === 'removed'
                            ? 'bg-slate-950/80 text-slate-600 border-l-2 border-slate-800'
                            : 'text-slate-200 border-l-2 border-transparent';
                        const marker =
                          row.kind === 'added'
                            ? '+'
                            : row.kind === 'modified'
                            ? '~'
                            : ' ';
                        const markerColor =
                          row.kind === 'added'
                            ? 'text-emerald-300 bg-emerald-500/15'
                            : row.kind === 'modified'
                            ? 'text-emerald-300 bg-emerald-500/15'
                            : 'text-slate-600';

                        return (
                          <div key={`r-${idx}`} className={`flex items-stretch ${rowBg}`}>
                            <span className="w-11 shrink-0 select-none text-right pr-2.5 py-0.5 text-[11px] text-slate-400 bg-slate-950/50 border-r border-slate-800 tabular-nums">
                              {row.rightLineNumber ?? ''}
                            </span>
                            <span className={`w-6 shrink-0 select-none text-center py-0.5 font-bold ${markerColor}`}>
                              {marker}
                            </span>
                            <span className="px-2 py-0.5 whitespace-pre">
                              {row.kind === 'removed' ? ' ' : row.rightText || ' '}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {codeViewMode === 'recommended' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Код, полностью изменённый в соответствии с рекомендациями
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  MI: {beforeMetrics.maintainabilityIndex} → {recommendedResult.metrics.maintainabilityIndex} · Нарушений стандарта: {beforeFindingsCount} → {recommendedResult.findings.length}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyRecommended}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedRecommended ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedRecommended ? 'Скопировано' : 'Копировать код'}
                </button>
                <button
                  type="button"
                  onClick={() => onApplyRecommendedCode(recommendedResult.code)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Применить в Версию 2
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-4 p-4 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-800">
                  Выполненные преобразования ({recommendedResult.appliedTransformations.length})
                </p>
                <ul className="space-y-2 text-xs text-slate-700">
                  {recommendedResult.appliedTransformations.map((step, i) => (
                    <li key={i} className="flex items-start gap-2 leading-relaxed">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-8 bg-slate-900 text-slate-100 h-[380px] overflow-auto flex font-mono text-xs leading-[1.6]">
                <div
                  aria-hidden="true"
                  className="select-none py-4 px-3 text-right text-[11px] text-slate-500 bg-slate-950/40 border-r border-slate-800 tabular-nums shrink-0"
                >
                  {recommendedResult.code.split('\n').map((_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>
                <pre className="p-4 whitespace-pre text-slate-100 flex-1">
                  {recommendedResult.code}
                </pre>
              </div>
            </div>
          </div>
        )}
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
