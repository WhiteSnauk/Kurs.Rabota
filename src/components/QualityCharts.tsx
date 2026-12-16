import React from 'react';
import { CodeMetrics } from '../analysis/types';

interface QualityChartsProps {
  beforeMetrics: CodeMetrics;
  afterMetrics: CodeMetrics;
  beforeFindingsCount: number;
  afterFindingsCount: number;
  isLoading: boolean;
}

export const QualityCharts: React.FC<QualityChartsProps> = ({
  beforeMetrics,
  afterMetrics,
  beforeFindingsCount,
  afterFindingsCount,
  isLoading,
}) => {
  if (isLoading) {
    return (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 animate-pulse space-y-4">
          <div className="h-4 w-40 bg-slate-200 rounded" />
          <div className="h-32 w-32 mx-auto rounded-full bg-slate-100 border-8 border-slate-200" />
          <div className="h-3 w-48 mx-auto bg-slate-200 rounded" />
        </div>
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 animate-pulse space-y-4">
          <div className="h-4 w-56 bg-slate-200 rounded" />
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="space-y-2">
              <div className="h-3 w-36 bg-slate-200 rounded" />
              <div className="h-2.5 w-full bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const afterOffset =
    circumference - (Math.min(100, Math.max(0, afterMetrics.maintainabilityIndex)) / 100) * circumference;
  const beforeOffset =
    circumference - (Math.min(100, Math.max(0, beforeMetrics.maintainabilityIndex)) / 100) * circumference;

  const barItems = [
    {
      label: 'Макс. цикломатическая сложность (McCabe)',
      before: beforeMetrics.maxCyclomaticComplexity,
      after: afterMetrics.maxCyclomaticComplexity,
      maxScale: Math.max(25, beforeMetrics.maxCyclomaticComplexity, afterMetrics.maxCyclomaticComplexity),
      unit: 'ед.',
      better: 'lower' as const,
    },
    {
      label: 'Когнитивная сложность кода',
      before: beforeMetrics.cognitiveComplexity,
      after: afterMetrics.cognitiveComplexity,
      maxScale: Math.max(80, beforeMetrics.cognitiveComplexity, afterMetrics.cognitiveComplexity),
      unit: 'б.',
      better: 'lower' as const,
    },
    {
      label: 'Макс. длина функции',
      before: beforeMetrics.maxFunctionLength,
      after: afterMetrics.maxFunctionLength,
      maxScale: Math.max(70, beforeMetrics.maxFunctionLength, afterMetrics.maxFunctionLength),
      unit: 'стр.',
      better: 'lower' as const,
    },
    {
      label: 'Индекс связности и модульности',
      before: beforeMetrics.cohesionPercent,
      after: afterMetrics.cohesionPercent,
      maxScale: 100,
      unit: '%',
      better: 'higher' as const,
    },
    {
      label: 'Нарушения стандартов кодирования',
      before: beforeFindingsCount,
      after: afterFindingsCount,
      maxScale: Math.max(40, beforeFindingsCount, afterFindingsCount),
      unit: 'шт.',
      better: 'lower' as const,
    },
  ];

  return (
    <section
      aria-label="Визуальное сравнение метрик качества"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
    >
      {/* Maintainability Index Gauge Card */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Индекс поддерживаемости (MI)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Шкала SEI (0–100) · целевой порог ≥ 65
          </p>
        </div>

        <div className="my-5 flex items-center justify-center">
          <div className="relative w-36 h-36 flex items-center justify-center">
            <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90" aria-hidden="true">
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="10"
              />
              {/* Before faint arc */}
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="#94A3B8"
                strokeWidth="10"
                strokeDasharray={circumference}
                strokeDashoffset={beforeOffset}
                strokeLinecap="round"
                opacity="0.45"
              />
              {/* After primary arc */}
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={afterMetrics.maintainabilityIndex >= 65 ? '#16A34A' : '#1D4ED8'}
                strokeWidth="10"
                strokeDasharray={circumference}
                strokeDashoffset={afterOffset}
                strokeLinecap="round"
                className="transition-[stroke-dashoffset] duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {afterMetrics.maintainabilityIndex}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                было {beforeMetrics.maintainabilityIndex}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>Прирост индекса</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            +{(afterMetrics.maintainabilityIndex - beforeMetrics.maintainabilityIndex).toFixed(1)} балла
          </span>
        </div>
      </div>

      {/* Horizontal Comparative Bars */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Профиль качества кода: До и После оптимизации
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сопоставление нагрузки сложности, размера функций и соблюдения стандартов
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
              До оптимизации
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
              После оптимизации
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {barItems.map((item) => {
            const beforePct = Math.min(100, Math.round((item.before / item.maxScale) * 100));
            const afterPct = Math.min(100, Math.round((item.after / item.maxScale) * 100));
            const isImproved =
              item.better === 'lower' ? item.after <= item.before : item.after >= item.before;

            return (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-slate-700 truncate">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    <span className="text-slate-400">{item.before}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className={isImproved ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-900'}>
                      {item.after} {item.unit}
                    </span>
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-300 transition-[width] duration-300"
                      style={{ width: `${Math.max(item.before > 0 ? 3 : 0, beforePct)}%` }}
                    />
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-300 ${
                        isImproved ? 'bg-blue-700' : 'bg-amber-600'
                      }`}
                      style={{ width: `${Math.max(item.after > 0 ? 3 : 0, afterPct)}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
