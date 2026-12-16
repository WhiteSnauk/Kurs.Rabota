import React from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';

interface AnalysisStatusBannerProps {
  isLoading: boolean;
  loadingStage: string;
  progressPercent: number;
  completionMessage: string | null;
  timestampLabel?: string;
}

export const AnalysisStatusBanner: React.FC<AnalysisStatusBannerProps> = ({
  isLoading,
  loadingStage,
  progressPercent,
  completionMessage,
  timestampLabel,
}) => {
  if (!isLoading && !completionMessage) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-lg border px-4 py-3 transition-colors duration-200 ${
        isLoading
          ? 'bg-blue-50/90 border-blue-200 text-blue-950'
          : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {isLoading ? (
            <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium truncate">
              {isLoading ? loadingStage : completionMessage}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-xs font-mono tabular-nums">
          {isLoading ? (
            <span className="font-semibold text-blue-800">{progressPercent}%</span>
          ) : (
            timestampLabel && (
              <span className="text-emerald-800">Обновлено в {timestampLabel}</span>
            )
          )}
        </div>
      </div>

      {isLoading && (
        <div className="mt-2.5 h-1.5 w-full bg-blue-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-700 transition-[width] duration-150 ease-out"
            style={{ width: `${Math.min(100, Math.max(8, progressPercent))}%` }}
          />
        </div>
      )}
    </div>
  );
};
