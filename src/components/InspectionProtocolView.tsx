import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Info,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { CODING_STANDARD_RULES } from '../analysis/inspectionEngine';
import {
  FindingStatus,
  InspectionFinding,
  SeverityLevel,
} from '../analysis/types';

interface InspectionProtocolViewProps {
  beforeFindings: InspectionFinding[];
  afterFindings: InspectionFinding[];
  manualFindings: InspectionFinding[];
  statusOverrides: Record<string, FindingStatus>;
  onUpdateFindingStatus: (id: string, status: FindingStatus) => void;
  onAddManualFinding: (finding: Omit<InspectionFinding, 'id' | 'source'>) => void;
  onDeleteManualFinding: (id: string) => void;
  onExportPdf: () => Promise<void>;
  isExportingPdf: boolean;
  pdfStatusMsg: string | null;
}

export const InspectionProtocolView: React.FC<InspectionProtocolViewProps> = ({
  beforeFindings,
  afterFindings,
  manualFindings,
  statusOverrides,
  onUpdateFindingStatus,
  onAddManualFinding,
  onDeleteManualFinding,
  onExportPdf,
  isExportingPdf,
  pdfStatusMsg,
}) => {
  const [versionTab, setVersionTab] = useState<'before' | 'after'>('before');
  const [severityFilter, setSeverityFilter] = useState<'Все' | SeverityLevel>('Все');
  const [showRulesModal, setShowRulesModal] = useState(false);

  const [ruleId, setRuleId] = useState('ST-01');
  const [lineInput, setLineInput] = useState('1');
  const [messageInput, setMessageInput] = useState('');
  const [recommendationInput, setRecommendationInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const combinedBefore = [...beforeFindings, ...manualFindings].map((f) => ({
    ...f,
    status: statusOverrides[f.id] ?? f.status,
  }));

  const activeList = versionTab === 'before' ? combinedBefore : afterFindings;
  const filteredFindings =
    severityFilter === 'Все'
      ? activeList
      : activeList.filter((f) => f.severity === severityFilter);

  const criticalCount = combinedBefore.filter((f) => f.severity === 'Критический').length;
  const mediumCount = combinedBefore.filter((f) => f.severity === 'Средний').length;
  const lowCount = combinedBefore.filter((f) => f.severity === 'Низкий').length;

  const eliminationRate =
    combinedBefore.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((combinedBefore.length - afterFindings.length) / combinedBefore.length) * 100)
          )
        )
      : 100;

  const handleSubmitFinding = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMessage = messageInput.trim();
    const trimmedRec = recommendationInput.trim();
    const parsedLine = Number(lineInput);

    if (!trimmedMessage) {
      setFormError('Укажите описание выявленного несоответствия.');
      return;
    }
    if (!Number.isInteger(parsedLine) || parsedLine < 1) {
      setFormError('Номер строки должен быть положительным целым числом.');
      return;
    }

    const selectedRule =
      CODING_STANDARD_RULES.find((r) => r.id === ruleId) ?? CODING_STANDARD_RULES[0];

    setFormError(null);
    onAddManualFinding({
      ruleId: selectedRule.id,
      ruleTitle: selectedRule.title,
      standardRef: selectedRule.standardRef,
      severity: selectedRule.severity,
      line: parsedLine,
      snippet: 'Ручная запись инспектора',
      message: trimmedMessage,
      recommendation: trimmedRec || selectedRule.recommendation,
      status: 'Выявлено',
    });

    setMessageInput('');
    setRecommendationInput('');
    setLineInput('1');
  };

  const renderSeverityLabel = (severity: SeverityLevel) => {
    if (severity === 'Критический') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
          <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
          Критический
        </span>
      );
    }
    if (severity === 'Средний') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Средний
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Info className="w-3.5 h-3.5 shrink-0" />
        Низкий
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Inspection Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Замечаний в исходном коде</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {combinedBefore.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Критич.: {criticalCount} · Средн.: {mediumCount} · Низк.: {lowCount}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">После оптимизации</p>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-bold text-emerald-700">
              {afterFindings.length}
            </span>
            <span className="text-xs font-semibold text-emerald-700">
              −{eliminationRate}% дефектов
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-[width] duration-300"
              style={{ width: `${eliminationRate}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Стандарты проверки</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {CODING_STANDARD_RULES.length} правил
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            ISO/IEC 25010 · Clean Code · ESLint
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Справочник стандартов</p>
            <p className="mt-1 text-xs text-slate-600">
              Перечень контролируемых правил и порогов качества
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRulesModal((prev) => !prev)}
            className="mt-3 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded-lg hover:bg-blue-100 transition-colors self-start cursor-pointer"
          >
            {showRulesModal ? 'Скрыть правила стандарта' : 'Показать правила стандарта'}
          </button>
        </div>
      </section>

      {/* Expandable Standard Rules Reference */}
      {showRulesModal && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              Регламент инспектирования кода (ST-01 — ST-10)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Код</th>
                  <th className="py-2.5 px-3">Правило</th>
                  <th className="py-2.5 px-3">Стандарт</th>
                  <th className="py-2.5 px-4">Рекомендация</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CODING_STANDARD_RULES.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900">
                      {rule.id}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{rule.title}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">{rule.standardRef}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{rule.recommendation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Inspection Protocol Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Протокол инспекции кода
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Реестр выявленных несоответствий стандартам кодирования с указанием строк и статуса устранения
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setVersionTab('before')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  versionTab === 'before'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                До оптимизации ({combinedBefore.length})
              </button>
              <button
                type="button"
                onClick={() => setVersionTab('after')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  versionTab === 'after'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                После оптимизации ({afterFindings.length})
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Все', 'Критический', 'Средний', 'Низкий'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    severityFilter === sev
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => onExportPdf()}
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
                  Экспорт в PDF (код + инспекция)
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

        {combinedBefore.some((f) => f.ruleId === 'ST-06') && (
          <div className="px-5 py-3 bg-amber-50/80 border-b border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <span className="font-semibold">INSP-02 (ST-06) — двухэтапное устранение магических чисел: </span>
              на <span className="font-medium">Этапе 1</span> (автолинтер, вынос в <code>PARAM_THRESHOLD_1…N</code>) статус — <span className="font-semibold">«Устранено частично»</span> (теряется семантика и может снижаться MI). Полный статус <span className="font-semibold">«Устранено»</span> достигается на <span className="font-medium">Этапе 2</span> с предметными константами <code>SCREAMING_SNAKE_CASE</code>.
            </p>
          </div>
        )}

        {filteredFindings.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              Нарушений стандарта по выбранному фильтру не обнаружено
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {versionTab === 'after'
                ? 'Оптимизированный код полностью соответствует всем автоматическим правилам инспектирования.'
                : 'Попробуйте выбрать другой уровень критичности или добавьте ручное замечание ниже.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">ID / Правило</th>
                  <th className="py-3 px-3">Критичность</th>
                  <th className="py-3 px-3 text-right">Строка</th>
                  <th className="py-3 px-3">Выявленное несоответствие</th>
                  <th className="py-3 px-3">Рекомендация</th>
                  <th className="py-3 px-4">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredFindings.map((finding) => (
                  <tr key={finding.id} className="hover:bg-slate-50/80 align-top">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {finding.id} · {finding.ruleId}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{finding.source}</div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {renderSeverityLabel(finding.severity)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                      {finding.line}
                    </td>
                    <td className="py-3.5 px-3 max-w-md">
                      <p className="text-slate-900 font-medium text-xs leading-relaxed">
                        {finding.message}
                      </p>
                      <code className="block mt-1.5 px-2.5 py-1 bg-slate-900 rounded text-[11px] font-mono text-slate-200 truncate max-w-sm">
                        {finding.snippet}
                      </code>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-600 max-w-xs leading-relaxed">
                      {finding.recommendation}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {versionTab === 'before' ? (
                          <select
                            aria-label={`Статус замечания ${finding.id}`}
                            value={finding.status}
                            onChange={(e) =>
                              onUpdateFindingStatus(
                                finding.id,
                                e.target.value as FindingStatus
                              )
                            }
                            className="bg-white border border-slate-300 rounded-md px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="Выявлено">Выявлено</option>
                            <option value="В работе">В работе</option>
                            <option value="Устранено частично">Устранено частично</option>
                            <option value="Устранено">Устранено</option>
                            <option value="Исправлено">Исправлено</option>
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-amber-700">
                            {finding.status}
                          </span>
                        )}
                        {finding.source === 'Ручная инспекция' && (
                          <button
                            type="button"
                            onClick={() => onDeleteManualFinding(finding.id)}
                            aria-label={`Удалить замечание ${finding.id}`}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Manual Inspection Finding Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Добавить замечание ручной инспекции в протокол
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Используется для фиксации архитектурных и бизнес-логических несоответствий при экспертном ревью кода
        </p>

        <form onSubmit={handleSubmitFinding} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label htmlFor="manual-rule" className="block text-xs font-medium text-slate-700 mb-1">
              Правило стандарта
            </label>
            <select
              id="manual-rule"
              value={ruleId}
              onChange={(e) => setRuleId(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {CODING_STANDARD_RULES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id}: {r.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="manual-line" className="block text-xs font-medium text-slate-700 mb-1">
              Номер строки
            </label>
            <input
              id="manual-line"
              type="number"
              min={1}
              value={lineInput}
              onChange={(e) => setLineInput(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-6">
            <label htmlFor="manual-message" className="block text-xs font-medium text-slate-700 mb-1">
              Описание несоответствия
            </label>
            <input
              id="manual-message"
              type="text"
              placeholder="Например: дублирование расчёта ставки НДС в двух ветках условия"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-9">
            <label htmlFor="manual-rec" className="block text-xs font-medium text-slate-700 mb-1">
              Рекомендация по исправлению (необязательно — подставится из правила)
            </label>
            <input
              id="manual-rec"
              type="text"
              placeholder="Вынести расчёт налога в единую чистую функцию после вычисления налогооблагаемой базы"
              value={recommendationInput}
              onChange={(e) => setRecommendationInput(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Добавить замечание
            </button>
          </div>
        </form>

        {formError && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700">
            {formError}
          </p>
        )}
      </section>
    </div>
  );
};
