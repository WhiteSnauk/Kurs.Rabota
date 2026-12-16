import React, { useEffect, useMemo, useState } from 'react';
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
  meta: 'metrikakod_student_meta_v1',
  manualFindings: 'metrikakod_manual_findings_v1',
  statusOverrides: 'metrikakod_status_overrides_v1',
  customScenarios: 'metrikakod_custom_scenarios_v1',
};

const DEFAULT_META: StudentMeta = {
  projectTitle: 'Оценка качества программного средства с помощью метрик и инспектирования кода',
  studentName: 'Иванов Алексей Сергеевич',
  groupName: 'ИСП-401',
  supervisorName: 'Петрова Е. В., к.т.н., доцент',
  organizationName: 'Колледж / Университет информационных технологий',
  year: '2026',
  repoUrl: 'https://github.com/student/metrika-kod-quality-audit',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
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
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  // Persisted state
  const [meta, setMeta] = useState<StudentMeta>(() =>
    readStorage<StudentMeta>(STORAGE_KEYS.meta, DEFAULT_META)
  );
  const [manualFindings, setManualFindings] = useState<InspectionFinding[]>(() =>
    readStorage<InspectionFinding[]>(STORAGE_KEYS.manualFindings, [])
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

  // Re-run tests whenever active preset or analyzed code or custom scenarios change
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

  const handleSelectPreset = (presetId: string) => {
    const found = CASE_STUDY_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(presetId);
    setBeforeCodeDraft(found.beforeCode);
    setAfterCodeDraft(found.afterCode);
    setAnalyzedBeforeCode(found.beforeCode);
    setAnalyzedAfterCode(found.afterCode);
    setLastAnalyzedAt(
      new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const handleRunAnalysis = () => {
    setAnalyzedBeforeCode(beforeCodeDraft);
    setAnalyzedAfterCode(afterCodeDraft);
    setLastAnalyzedAt(
      new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const handleResetPreset = () => {
    setBeforeCodeDraft(activePreset.beforeCode);
    setAfterCodeDraft(activePreset.afterCode);
    setAnalyzedBeforeCode(activePreset.beforeCode);
    setAnalyzedAfterCode(activePreset.afterCode);
    setLastAnalyzedAt(
      new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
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
    setTestResults(runTestScenarios(analyzedBeforeCode, analyzedAfterCode, allScenarios));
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
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation (260px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[260px] bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              МетрикаКод
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Закрыть меню"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-4 border-b border-slate-100">
            <p className="text-xs font-medium text-slate-500">Тема 6 · Курсовой проект</p>
            <p className="mt-1 text-xs font-medium text-slate-800 leading-snug">
              Оценка качества ПС с помощью метрик и инспектирования кода
            </p>
            <p className="mt-1.5 text-[11px] font-mono text-slate-500">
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
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors text-left cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700 truncate">{meta.studentName}</p>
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
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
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
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              onBeforeCodeChange={setBeforeCodeDraft}
              onAfterCodeChange={setAfterCodeDraft}
              onRunAnalysis={handleRunAnalysis}
              onResetPreset={handleResetPreset}
              beforeMetrics={beforeMetrics}
              afterMetrics={afterMetrics}
              deltas={deltas}
              beforeFindingsCount={beforeFindings.length + manualFindings.length}
              afterFindingsCount={afterFindings.length}
              lastAnalyzedAt={lastAnalyzedAt}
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
            />
          )}

          {activeTab === 'recommendations' && (
            <RecommendationsView
              beforeMetrics={beforeMetrics}
              afterMetrics={afterMetrics}
              beforeFindings={beforeFindings}
              afterFindings={afterFindings}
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
              }}
              onUpdateMeta={setMeta}
            />
          )}
        </main>
      </div>
    </div>
  );
}
