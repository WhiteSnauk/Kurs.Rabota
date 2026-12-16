import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CompetencyCode,
  TestExecutionResult,
  TestScenario,
} from '../analysis/types';
import { AnalysisStatusBanner } from './AnalysisStatusBanner';

interface TestScenariosViewProps {
  scenarios: TestScenario[];
  results: TestExecutionResult[];
  coverageBefore: number;
  coverageAfter: number;
  defaultTargetFunction: string;
  onRunAllTests: () => void;
  onAddScenario: (scenario: Omit<TestScenario, 'id'>) => void;
  onDeleteScenario: (id: string) => void;
  isRunningTests: boolean;
  testStage: string;
  testProgress: number;
  testCompletionMsg: string | null;
  lastTestedAt: string;
}

export const TestScenariosView: React.FC<TestScenariosViewProps> = ({
  scenarios,
  results,
  coverageBefore,
  coverageAfter,
  defaultTargetFunction,
  onRunAllTests,
  onAddScenario,
  onDeleteScenario,
  isRunningTests,
  testStage,
  testProgress,
  testCompletionMsg,
  lastTestedAt,
}) => {
  const [compFilter, setCompFilter] = useState<'Все' | CompetencyCode>('Все');

  const [title, setTitle] = useState('');
  const [competency, setCompetency] = useState<CompetencyCode>('ПК 2.4');
  const [category, setCategory] = useState<TestScenario['category']>('Позитивный');
  const [targetFunction, setTargetFunction] = useState(defaultTargetFunction);

  useEffect(() => {
    setTargetFunction(defaultTargetFunction);
  }, [defaultTargetFunction]);

  const [inputArgsJson, setInputArgsJson] = useState('');
  const [expectedField, setExpectedField] = useState('');
  const [expectedValue, setExpectedValue] = useState('');
  const [expectThrow, setExpectThrow] = useState(false);
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredScenarios =
    compFilter === 'Все'
      ? scenarios
      : scenarios.filter((s) => s.competency === compFilter);

  const passedBeforeCount = results.filter((r) => r.passedBefore).length;
  const passedAfterCount = results.filter((r) => r.passedAfter).length;
  const totalTimeMs = results.reduce((sum, r) => sum + r.durationMs, 0).toFixed(2);
  const passPercentAfter =
    scenarios.length > 0 ? Math.round((passedAfterCount / scenarios.length) * 100) : 0;

  const handleCreateScenario = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Введите название тестового сценария.');
      return;
    }
    if (!targetFunction.trim()) {
      setFormError('Укажите имя тестируемой функции.');
      return;
    }
    try {
      const parsed = JSON.parse(inputArgsJson || '[]');
      if (!Array.isArray(parsed)) {
        setFormError('Входные аргументы должны быть корректным JSON-массивом, например: [[], "VIP", "", "MSK", false]');
        return;
      }
    } catch {
      setFormError('Некорректный JSON-массив аргументов.');
      return;
    }

    if (!expectThrow && !expectedValue.trim()) {
      setFormError('Укажите ожидаемое значение или отметьте ожидание исключения.');
      return;
    }

    setFormError(null);
    const parsedNum = Number(expectedValue);
    const normalizedExpectedVal =
      expectedValue === 'true'
        ? true
        : expectedValue === 'false'
        ? false
        : !Number.isNaN(parsedNum) && expectedValue.trim() !== ''
        ? parsedNum
        : expectedValue;

    onAddScenario({
      title: title.trim(),
      competency,
      category,
      targetFunction: targetFunction.trim(),
      inputArgsJson: inputArgsJson.trim() || '[]',
      inputDescription: inputArgsJson.trim() || '[]',
      expectedField: expectedField.trim() || undefined,
      expectedValue: expectThrow ? undefined : normalizedExpectedVal,
      expectThrow,
      expectedOutcome:
        expectedOutcome.trim() ||
        (expectThrow
          ? 'Выброс контролируемого исключения'
          : `Ожидается ${expectedField ? `${expectedField}=` : ''}${expectedValue}`),
      isBuiltIn: false,
    });

    setTitle('');
    setInputArgsJson('');
    setExpectedField('');
    setExpectedValue('');
    setExpectedOutcome('');
    setExpectThrow(false);
  };

  return (
    <div className="space-y-6">
      {/* Status / Loading Feedback Banner */}
      <AnalysisStatusBanner
        isLoading={isRunningTests}
        loadingStage={testStage}
        progressPercent={testProgress}
        completionMessage={testCompletionMsg}
        timestampLabel={lastTestedAt}
      />

      {/* Coverage & Execution KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Пройдено (После оптимизации)</p>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-bold text-emerald-700">
              {passedAfterCount} / {scenarios.length}
            </span>
            <span className="text-xs font-semibold text-emerald-700">{passPercentAfter}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-[width] duration-300"
              style={{ width: `${passPercentAfter}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Пройдено (До оптимизации)</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {passedBeforeCount} / {scenarios.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Время прогона: {totalTimeMs} мс
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Покрытие базисных путей</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {coverageBefore}% → {coverageAfter}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            По методике McCabe Basis Path
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Исполнение в песочнице</p>
            <p className="mt-1 text-xs text-slate-600">
              Реальный вызов функций обеих версий кода с проверкой инвариантов
            </p>
          </div>
          <button
            type="button"
            disabled={isRunningTests}
            onClick={onRunAllTests}
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors self-start whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-75"
          >
            {isRunningTests ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Выполняются тесты...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Запустить все тесты
              </>
            )}
          </button>
        </div>
      </section>

      {/* Scenarios Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Матрица тестовых сценариев и результаты выполнения
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сопоставление реакции исходного и оптимизированного модулей на позитивных, граничных и негативных входах
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['Все', 'ПК 2.1', 'ПК 2.4', 'ПК 2.5'] as const).map((comp) => (
              <button
                key={comp}
                type="button"
                onClick={() => setCompFilter(comp)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compFilter === comp
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {comp}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Сценарий</th>
                <th className="py-3 px-3">Тип / Компетенция</th>
                <th className="py-3 px-3">Ожидаемый результат</th>
                <th className="py-3 px-3">До оптимизации</th>
                <th className="py-3 px-3">После оптимизации</th>
                <th className="py-3 px-4 text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {isRunningTests
                ? [1, 2, 3, 4].map((idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-3.5 px-4">
                        <div className="h-3.5 w-48 bg-slate-200 rounded" />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="h-3 w-20 bg-slate-100 rounded" />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="h-3 w-40 bg-slate-100 rounded" />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="h-3 w-24 bg-slate-200 rounded" />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="h-3 w-24 bg-slate-200 rounded" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-3 w-12 ml-auto bg-slate-100 rounded" />
                      </td>
                    </tr>
                  ))
                : filteredScenarios.map((sc) => {
                    const res = results.find((r) => r.scenarioId === sc.id);
                    return (
                      <tr key={sc.id} className="hover:bg-slate-50/80 align-top">
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {sc.id} · {sc.title}
                          </div>
                          <div className="mt-1 text-[11px] font-mono text-slate-500 break-all">
                            {sc.targetFunction}({sc.inputArgsJson.slice(1, -1)})
                          </div>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-600">
                          <div className="font-medium text-slate-800">{sc.category}</div>
                          <div className="text-slate-500 mt-0.5">{sc.competency}</div>
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-700 max-w-xs leading-relaxed">
                          {sc.expectedOutcome}
                        </td>
                        <td className="py-3.5 px-3 max-w-[200px]">
                          {res ? (
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  res.passedBefore ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {res.passedBefore ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {res.passedBefore ? 'Пройден' : 'Не пройден'}
                              </span>
                              <p className="text-[11px] font-mono text-slate-500 break-words">
                                {res.errorBefore ?? res.beforeOutput}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Ожидает запуска</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 max-w-[220px]">
                          {res ? (
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  res.passedAfter ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {res.passedAfter ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {res.passedAfter ? 'Пройден' : 'Не пройден'}
                              </span>
                              <p className="text-[11px] font-mono text-slate-500 break-words">
                                {res.errorAfter ?? res.afterOutput}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Ожидает запуска</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {!sc.isBuiltIn ? (
                            <button
                              type="button"
                              onClick={() => onDeleteScenario(sc.id)}
                              aria-label={`Удалить сценарий ${sc.id}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Базовый</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Custom Test Scenario Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Добавить пользовательский тестовый сценарий
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Сценарий автоматически исполнится в браузере на обеих версиях кода и войдёт в итоговый отчёт
        </p>

        <form onSubmit={handleCreateScenario} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5">
            <label htmlFor="tc-title" className="block text-xs font-medium text-slate-700 mb-1">
              Название сценария
            </label>
            <input
              id="tc-title"
              type="text"
              placeholder="Например: Проверка гостевого заказа на 1000 ₽ в регионе"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="tc-comp" className="block text-xs font-medium text-slate-700 mb-1">
              Компетенция
            </label>
            <select
              id="tc-comp"
              value={competency}
              onChange={(e) => setCompetency(e.target.value as CompetencyCode)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ПК 2.1">ПК 2.1</option>
              <option value="ПК 2.4">ПК 2.4</option>
              <option value="ПК 2.5">ПК 2.5</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="tc-category" className="block text-xs font-medium text-slate-700 mb-1">
              Категория проверки
            </label>
            <select
              id="tc-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TestScenario['category'])}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Позитивный">Позитивный</option>
              <option value="Граничные значения">Граничные значения</option>
              <option value="Обработка ошибок">Обработка ошибок</option>
              <option value="Производительность и стиль">Производительность и стиль</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="tc-fn" className="block text-xs font-medium text-slate-700 mb-1">
              Целевая функция
            </label>
            <input
              id="tc-fn"
              type="text"
              value={targetFunction}
              onChange={(e) => setTargetFunction(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-5">
            <label htmlFor="tc-args" className="block text-xs font-medium text-slate-700 mb-1">
              Аргументы вызова (JSON-массив)
            </label>
            <input
              id="tc-args"
              type="text"
              placeholder='[[{"price":1000,"qty":1}], "GUEST", "", "NSK", false]'
              value={inputArgsJson}
              onChange={(e) => setInputArgsJson(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="tc-field" className="block text-xs font-medium text-slate-700 mb-1">
              Поле результата
            </label>
            <input
              id="tc-field"
              type="text"
              placeholder="finalTotal"
              disabled={expectThrow}
              value={expectedField}
              onChange={(e) => setExpectedField(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="tc-val" className="block text-xs font-medium text-slate-700 mb-1">
              Ожидаемое значение
            </label>
            <input
              id="tc-val"
              type="text"
              placeholder="1700"
              disabled={expectThrow}
              value={expectedValue}
              onChange={(e) => setExpectedValue(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3 flex items-end justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={expectThrow}
                onChange={(e) => setExpectThrow(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Ожидается исключение
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Добавить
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
