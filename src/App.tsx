import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Lightbulb,
  Menu,
  X,
} from 'lucide-react';
import { analyzeCodeMetrics, compareMetrics } from './analysis/metricsEngine';
import { inspectCode } from './analysis/inspectionEngine';
import { generateInspectionAndCodePdfBlob } from './analysis/pdfExporter';
import { CASE_STUDY_PRESETS } from './analysis/presets';
import { estimateBranchCoverage, runTestScenarios } from './analysis/testRunner';
import {
  FindingStatus,
  InspectionFinding,
  StudentMeta,
  TestExecutionResult,
  TestScenario,
} from './analysis/types';
import { MetricsComparisonView } from './components/MetricsComparisonView';
import { InspectionProtocolView } from './components/InspectionProtocolView';
import { TestScenariosView } from './components/TestScenariosView';
import { RecommendationsView } from './components/RecommendationsView';
import { DefensePackageView } from './components/DefensePackageView';

type NavTab = 'metrics' | 'inspection' | 'tests' | 'recommendations' | 'defense';

const STORAGE_KEYS = {
  meta: 'metrikakod_student_meta_v2',
  manualFindings: 'metrikakod_manual_findings_v2',
  statusOverrides: 'metrikakod_status_overrides_v2',
  customScenarios: 'metrikakod_custom_scenarios_v2',
};

const DEFAULT_META: StudentMeta = {
  projectTitle: 'Оценка качества программного средства с помощью метрик и инспектирования кода',
  studentName: 'Иванов Алексей Сергеевич',
  groupName: 'ИСП-431',
  supervisorName: 'Роман Владимирович',
  organizationName: 'НЭМК',
  year: '2026',
  repoUrl: 'https://github.com/WhiteSnauk/Kurs.Rabota',
};

const DEFAULT_MANUAL_FINDINGS: InspectionFinding[] = [
  {
    id: 'MAN-01',
    ruleId: 'ST-03',
    ruleTitle: 'Глубокая вложенность блоков (> 3 уровней)',
    standardRef: 'ESLint max-depth / Clean Code',
    severity: 'Критический',
    line: 8,
    snippet: 'if (items != null && items.length > 0) { for (var i = 0; ...)',
    message: 'Глубокие вложенные if/else внутри try-блока затрудняют чтение и анализ ветвей исполнения.',
    recommendation: 'Заменить вложенность на Guard Clauses и декомпозировать шаги расчёта на отдельные функции.',
    status: 'Выявлено',
    source: 'Ручная инспекция',
  },
  {
    id: 'MAN-02',
    ruleId: 'ST-07',
    ruleTitle: 'Подавление исключений и отсутствие валидации пустой корзины',
    standardRef: 'ISO 25010 (Надёжность / Устойчивость к ошибкам)',
    severity: 'Критический',
    line: 61,
    snippet: '} else { return null; }',
    message: 'Отсутствует явная валидация items.length === 0: вместо ошибки валидации возвращается null.',
    recommendation: 'Вынести проверку массива items в validateOrderItems() с явным throw new Error(...).',
    status: 'Выявлено',
    source: 'Ручная инспекция',
  },
  {
    id: 'MAN-03',
    ruleId: 'ST-07',
    ruleTitle: 'Отсутствие проверки некорректной цены и количества (price <= 0)',
    standardRef: 'ISO 25010 (Надёжность / Целостность данных)',
    severity: 'Средний',
    line: 12,
    snippet: "} else { console.log('bad item'); }",
    message: 'При price <= 0 или qty <= 0 позиция молча пропускается через console.log вместо отклонения заказа.',
    recommendation: 'Прерывать расчёт информативным исключением при обнаружении товара с price <= 0 или qty <= 0.',
    status: 'Выявлено',
    source: 'Ручная инспекция',
  },
  {
    id: 'MAN-04',
    ruleId: 'ST-04',
    ruleTitle: 'Перезапись скидки VIP-клиента при применении промокода SPRING20',
    standardRef: 'Логическая корректность / Code Review',
    severity: 'Критический',
    line: 27,
    snippet: "if (coupon == 'SPRING20') { discount = total * 0.08; }",
    message: 'Оператор «=» вместо «+=» затирает уже начисленную скидку клиента и нарушает лимит суммирования.',
    recommendation: 'Вынести расчёт скидок в изолированную функцию calculateDiscount() с проверкой потолка MAX_DISCOUNT_RATIO.',
    status: 'Выявлено',
    source: 'Ручная инспекция',
  },
];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowTimeStr(): string {
  return new Date().toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('metrics');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activePresetId, setActivePresetId] = useState<string>(CASE_STUDY_PRESETS[0].id);
  const activePreset = useMemo(
    () => CASE_STUDY_PRESETS.find((p) => p.id === activePresetId) ?? CASE_STUDY_PRESETS[0],
    [activePresetId]
  );

  // Editable code buffers + committed analysis state
  const [beforeCodeDraft, setBeforeCodeDraft] = useState<string>(activePreset.beforeCode);
  const [afterCodeDraft, setAfterCodeDraft] = useState<string>(activePreset.afterCode);
  const [analyzedBeforeCode, setAnalyzedBeforeCode] = useState<string>(activePreset.beforeCode);
  const [analyzedAfterCode, setAnalyzedAfterCode] = useState<string>(activePreset.afterCode);
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<string>(() => nowTimeStr());

  // Explicit loading & completion state for analysis
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisCompletionMsg, setAnalysisCompletionMsg] = useState<string | null>(
    'Анализ выполнен · Результаты расчёта метрик и инспекции готовы к просмотру'
  );
  const analysisTimersRef = useRef<number[]>([]);

  // Explicit loading & completion state for test runner
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [testStage, setTestStage] = useState('');
  const [testProgress, setTestProgress] = useState(0);
  const [testCompletionMsg, setTestCompletionMsg] = useState<string | null>(
    'Тестовые сценарии готовы · Нажмите «Запустить все тесты» для повторного прогона'
  );
  const [lastTestedAt, setLastTestedAt] = useState<string>(() => nowTimeStr());
  const testTimersRef = useRef<number[]>([]);

  // PDF export state
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfStatusMsg, setPdfStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      analysisTimersRef.current.forEach((id) => window.clearTimeout(id));
      testTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Persisted state
  const [meta, setMeta] = useState<StudentMeta>(() =>
    readStorage<StudentMeta>(STORAGE_KEYS.meta, DEFAULT_META)
  );
  const [manualFindings, setManualFindings] = useState<InspectionFinding[]>(() =>
    readStorage<InspectionFinding[]>(STORAGE_KEYS.manualFindings, DEFAULT_MANUAL_FINDINGS)
  );
  const [statusOverrides, setStatusOverrides] = useState<Record<string, FindingStatus>>(() =>
    readStorage<Record<string, FindingStatus>>(STORAGE_KEYS.statusOverrides, {})
  );
  const [customScenarios, setCustomScenarios] = useState<TestScenario[]>(() =>
    readStorage<TestScenario[]>(STORAGE_KEYS.customScenarios, [])
  );

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify(meta));
  }, [meta]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.manualFindings, JSON.stringify(manualFindings));
  }, [manualFindings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.statusOverrides, JSON.stringify(statusOverrides));
  }, [statusOverrides]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customScenarios, JSON.stringify(customScenarios));
  }, [customScenarios]);

  // Core computed metrics & findings
  const beforeMetrics = useMemo(() => analyzeCodeMetrics(analyzedBeforeCode), [analyzedBeforeCode]);
  const afterMetrics = useMemo(() => analyzeCodeMetrics(analyzedAfterCode), [analyzedAfterCode]);
  const deltas = useMemo(
    () => compareMetrics(beforeMetrics, afterMetrics),
    [beforeMetrics, afterMetrics]
  );

  const beforeFindings = useMemo(() => inspectCode(analyzedBeforeCode), [analyzedBeforeCode]);
  const afterFindings = useMemo(() => inspectCode(analyzedAfterCode), [analyzedAfterCode]);

  const allScenarios = useMemo(
    () => [...activePreset.testScenarios, ...customScenarios],
    [activePreset.testScenarios, customScenarios]
  );

  const [testResults, setTestResults] = useState<TestExecutionResult[]>(() =>
    runTestScenarios(
      activePreset.beforeCode,
      activePreset.afterCode,
      activePreset.testScenarios
    )
  );

  useEffect(() => {
    setTestResults(runTestScenarios(analyzedBeforeCode, analyzedAfterCode, allScenarios));
  }, [analyzedBeforeCode, analyzedAfterCode, allScenarios]);

  const coverageBefore = useMemo(
    () =>
      estimateBranchCoverage(
        beforeMetrics.totalCyclomaticComplexity,
        allScenarios.length,
        testResults.filter((r) => r.passedBefore).length
      ),
    [beforeMetrics.totalCyclomaticComplexity, allScenarios.length, testResults]
  );

  const coverageAfter = useMemo(
    () =>
      estimateBranchCoverage(
        afterMetrics.totalCyclomaticComplexity,
        allScenarios.length,
        testResults.filter((r) => r.passedAfter).length
      ),
    [afterMetrics.totalCyclomaticComplexity, allScenarios.length, testResults]
  );

  const triggerTimedAnalysis = (nextBefore: string, nextAfter: string, summaryTitle: string) => {
    analysisTimersRef.current.forEach((id) => window.clearTimeout(id));
    analysisTimersRef.current = [];

    setIsAnalyzing(true);
    setAnalysisProgress(25);
    setAnalysisStage('Лексический разбор исходного кода и подсчёт метрик размера...');

    const t1 = window.setTimeout(() => {
      setAnalysisProgress(65);
      setAnalysisStage('Расчёт сложности McCabe, Холстеда и инспектирование по 10 правилам...');
    }, 180);

    const t2 = window.setTimeout(() => {
      setAnalyzedBeforeCode(nextBefore);
      setAnalyzedAfterCode(nextAfter);
      setLastAnalyzedAt(nowTimeStr());
      setAnalysisProgress(100);
      setIsAnalyzing(false);
      setAnalysisCompletionMsg(`${summaryTitle} · Можно просматривать обновлённые метрики и графики`);
    }, 420);

    analysisTimersRef.current = [t1, t2];
  };

  const handleSelectPreset = (presetId: string) => {
    const found = CASE_STUDY_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(presetId);
    setBeforeCodeDraft(found.beforeCode);
    setAfterCodeDraft(found.afterCode);
    triggerTimedAnalysis(found.beforeCode, found.afterCode, `Модуль «${found.title}» проанализирован`);
  };

  const handleRunAnalysis = () => {
    triggerTimedAnalysis(beforeCodeDraft, afterCodeDraft, 'Анализ успешно завершён');
  };

  const handleResetPreset = () => {
    setBeforeCodeDraft(activePreset.beforeCode);
    setAfterCodeDraft(activePreset.afterCode);
    triggerTimedAnalysis(
      activePreset.beforeCode,
      activePreset.afterCode,
      'Исходный пример восстановлен и проанализирован'
    );
  };

  const handleApplyRecommendedCode = (recommendedCode: string) => {
    setAfterCodeDraft(recommendedCode);
    setActiveTab('metrics');
    triggerTimedAnalysis(
      beforeCodeDraft,
      recommendedCode,
      'Код, изменённый по рекомендациям, подставлен в Версию 2 и проанализирован'
    );
  };

  const handleExportPdf = async (
    overrideCode?: string,
    appliedTransformations?: string[]
  ) => {
    setIsExportingPdf(true);
    setPdfStatusMsg(null);
    try {
      const targetCode = overrideCode ?? analyzedAfterCode;
      const targetAfterMetrics = overrideCode ? analyzeCodeMetrics(targetCode) : afterMetrics;
      const targetAfterFindings = overrideCode ? inspectCode(targetCode) : afterFindings;
      const targetDeltas = overrideCode
        ? compareMetrics(beforeMetrics, targetAfterMetrics)
        : deltas;

      const blob = await generateInspectionAndCodePdfBlob({
        presetTitle: activePreset.title,
        meta,
        beforeMetrics,
        afterMetrics: targetAfterMetrics,
        deltas: targetDeltas,
        beforeFindings,
        afterFindings: targetAfterFindings,
        manualFindings,
        refactoredCode: targetCode,
        appliedTransformations,
      });

      const filename = 'otchet-kod-i-inspekciya.pdf';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setPdfStatusMsg(`PDF-документ «${filename}» (код и результаты инспекции) успешно сформирован и скачан.`);
    } catch (err) {
      console.error(err);
      setPdfStatusMsg('Не удалось сформировать PDF-документ. Повторите попытку.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleUpdateFindingStatus = (id: string, status: FindingStatus) => {
    setStatusOverrides((prev) => ({ ...prev, [id]: status }));
  };

  const handleAddManualFinding = (finding: Omit<InspectionFinding, 'id' | 'source'>) => {
    const nextNum = manualFindings.length + 1;
    const newFinding: InspectionFinding = {
      ...finding,
      id: `MAN-${String(nextNum).padStart(2, '0')}`,
      source: 'Ручная инспекция',
    };
    setManualFindings((prev) => [...prev, newFinding]);
  };

  const handleDeleteManualFinding = (id: string) => {
    setManualFindings((prev) => prev.filter((f) => f.id !== id));
  };

  const handleRunAllTests = () => {
    testTimersRef.current.forEach((id) => window.clearTimeout(id));
    testTimersRef.current = [];

    setIsRunningTests(true);
    setTestProgress(30);
    setTestStage('Подготовка песочницы и входных параметров сценариев...');

    const t1 = window.setTimeout(() => {
      setTestProgress(70);
      setTestStage('Выполнение сценариев на исходной и оптимизированной версиях...');
    }, 180);

    const t2 = window.setTimeout(() => {
      const nextResults = runTestScenarios(analyzedBeforeCode, analyzedAfterCode, allScenarios);
      setTestResults(nextResults);
      const passedAfter = nextResults.filter((r) => r.passedAfter).length;
      setLastTestedAt(nowTimeStr());
      setTestProgress(100);
      setIsRunningTests(false);
      setTestCompletionMsg(
        `Тестирование завершено · На оптимизированном коде пройдено ${passedAfter} из ${nextResults.length} сценариев`
      );
    }, 420);

    testTimersRef.current = [t1, t2];
  };

  const handleAddScenario = (scenario: Omit<TestScenario, 'id'>) => {
    const nextIdx = activePreset.testScenarios.length + customScenarios.length + 1;
    const newScenario: TestScenario = {
      ...scenario,
      id: `TC-${String(nextIdx).padStart(2, '0')}`,
    };
    setCustomScenarios((prev) => [...prev, newScenario]);
  };

  const handleDeleteScenario = (id: string) => {
    setCustomScenarios((prev) => prev.filter((s) => s.id !== id));
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'metrics', label: 'Анализ метрик', icon: BarChart3 },
    { id: 'inspection', label: 'Протокол инспекции', icon: ClipboardCheck },
    { id: 'tests', label: 'Тестовые сценарии', icon: FlaskConical },
    { id: 'recommendations', label: 'Рекомендации и ПК', icon: Lightbulb },
    { id: 'defense', label: 'Отчёт и защита', icon: FileText },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Анализ метрик';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation (260px, deep slate architectural chrome) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[260px] bg-slate-900 text-slate-200 border-r border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect x="2" y="2" width="20" height="20" rx="5" fill="#1D4ED8" />
                <path
                  d="M7 15V11M12 15V7M17 15V9"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
                МетрикаКод
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Закрыть меню"
              className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 py-4 border-b border-slate-800/80">
            <p className="text-xs font-medium text-slate-400">Тема 6 · Курсовой проект</p>
            <p className="mt-1 text-xs font-medium text-slate-200 leading-snug">
              Оценка качества ПС с помощью метрик и инспектирования кода
            </p>
            <p className="mt-1.5 text-[11px] font-mono text-slate-400">
              ПК 2.1 · ПК 2.4 · ПК 2.5
            </p>
          </div>

          <nav aria-label="Разделы оценки качества" className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors text-left cursor-pointer ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1">
          <p className="font-medium text-slate-200 truncate">{meta.studentName}</p>
          <p>Группа {meta.groupName} · {meta.year} г.</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть навигацию"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                Лаборатория качества ПО
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('defense')}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Пакет к защите
          </button>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {activeTab === 'metrics' && (
            <MetricsComparisonView
              presets={CASE_STUDY_PRESETS}
              activePresetId={activePresetId}
              onSelectPreset={handleSelectPreset}
              beforeCode={beforeCodeDraft}
              afterCode={afterCodeDraft}
              analyzedBeforeCode={analyzedBeforeCode}
              analyzedAfterCode={analyzedAfterCode}
              preferredBeforeCode={activePreset.beforeCode}
              preferredAfterCode={activePreset.afterCode}
              onBeforeCodeChange={setBeforeCodeDraft}
              onAfterCodeChange={setAfterCodeDraft}
              onApplyRecommendedCode={handleApplyRecommendedCode}
              onRunAnalysis={handleRunAnalysis}
              onResetPreset={handleResetPreset}
              onExportPdf={handleExportPdf}
              isExportingPdf={isExportingPdf}
              pdfStatusMsg={pdfStatusMsg}
              beforeMetrics={beforeMetrics}
              afterMetrics={afterMetrics}
              deltas={deltas}
              beforeFindingsCount={beforeFindings.length + manualFindings.length}
              afterFindingsCount={afterFindings.length}
              lastAnalyzedAt={lastAnalyzedAt}
              isAnalyzing={isAnalyzing}
              analysisStage={analysisStage}
              analysisProgress={analysisProgress}
              analysisCompletionMsg={analysisCompletionMsg}
            />
          )}

          {activeTab === 'inspection' && (
            <InspectionProtocolView
              beforeFindings={beforeFindings}
              afterFindings={afterFindings}
              manualFindings={manualFindings}
              statusOverrides={statusOverrides}
              onUpdateFindingStatus={handleUpdateFindingStatus}
              onAddManualFinding={handleAddManualFinding}
              onDeleteManualFinding={handleDeleteManualFinding}
              onExportPdf={() => handleExportPdf()}
              isExportingPdf={isExportingPdf}
              pdfStatusMsg={pdfStatusMsg}
            />
          )}

          {activeTab === 'tests' && (
            <TestScenariosView
              scenarios={allScenarios}
              results={testResults}
              coverageBefore={coverageBefore}
              coverageAfter={coverageAfter}
              defaultTargetFunction={activePreset.entryFunction}
              onRunAllTests={handleRunAllTests}
              onAddScenario={handleAddScenario}
              onDeleteScenario={handleDeleteScenario}
              isRunningTests={isRunningTests}
              testStage={testStage}
              testProgress={testProgress}
              testCompletionMsg={testCompletionMsg}
              lastTestedAt={lastTestedAt}
            />
          )}

          {activeTab === 'recommendations' && (
            <RecommendationsView
              analyzedBeforeCode={analyzedBeforeCode}
              preferredBeforeCode={activePreset.beforeCode}
              preferredAfterCode={activePreset.afterCode}
              beforeMetrics={beforeMetrics}
              afterMetrics={afterMetrics}
              beforeFindings={beforeFindings}
              afterFindings={afterFindings}
              scenarios={allScenarios}
              testResults={testResults}
              lastAnalyzedAt={lastAnalyzedAt}
              onApplyRecommendedCode={handleApplyRecommendedCode}
              onExportPdf={handleExportPdf}
              isExportingPdf={isExportingPdf}
              pdfStatusMsg={pdfStatusMsg}
            />
          )}

          {activeTab === 'defense' && (
            <DefensePackageView
              context={{
                presetTitle: activePreset.title,
                meta,
                beforeMetrics,
                afterMetrics,
                deltas,
                beforeFindings,
                afterFindings,
                manualFindings,
                scenarios: allScenarios,
                testResults,
                coverageBefore,
                coverageAfter,
                beforeCode: analyzedBeforeCode,
                afterCode: analyzedAfterCode,
              }}
              onUpdateMeta={setMeta}
              onExportPdf={() => handleExportPdf()}
              isExportingPdf={isExportingPdf}
              pdfStatusMsg={pdfStatusMsg}
            />
          )}
        </main>
      </div>
    </div>
  );
}
