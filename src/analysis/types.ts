export type SeverityLevel = 'Критический' | 'Средний' | 'Низкий';

export type FindingStatus =
  | 'Выявлено'
  | 'В работе'
  | 'Устранено частично'
  | 'Устранено'
  | 'Исправлено';

export type CompetencyCode = 'ПК 2.1' | 'ПК 2.4' | 'ПК 2.5';

export interface FunctionMetric {
  name: string;
  startLine: number;
  endLine: number;
  linesCount: number;
  paramsCount: number;
  cyclomaticComplexity: number;
  cognitiveComplexity: number;
  maxNestingDepth: number;
  hasDocComment: boolean;
}

export interface CodeMetrics {
  // Size metrics (Метрики размера)
  totalLines: number;
  sloc: number;
  commentLines: number;
  blankLines: number;
  commentDensityPercent: number;
  functionCount: number;
  avgFunctionLength: number;
  maxFunctionLength: number;

  // Complexity metrics (Метрики сложности)
  totalCyclomaticComplexity: number;
  avgCyclomaticComplexity: number;
  maxCyclomaticComplexity: number;
  cognitiveComplexity: number;
  maxNestingDepth: number;
  halsteadVocabulary: number;
  halsteadLength: number;
  halsteadVolume: number;
  halsteadEffort: number;

  // Coupling & Cohesion (Связность и сцепление)
  fanOut: number;
  magicNumbersCount: number;
  cohesionPercent: number;
  maintainabilityIndex: number;

  // Function breakdown
  functions: FunctionMetric[];
}

export interface MetricDelta {
  key: string;
  label: string;
  category: 'Размер' | 'Сложность' | 'Связность' | 'Сопровождаемость';
  unit: string;
  before: number;
  after: number;
  diff: number;
  percentChange: number;
  betterDirection: 'lower' | 'higher';
  improved: boolean;
  normThreshold: string;
}

export interface InspectionRule {
  id: string;
  title: string;
  standardRef: string;
  severity: SeverityLevel;
  description: string;
  recommendation: string;
}

export interface InspectionFinding {
  id: string;
  ruleId: string;
  ruleTitle: string;
  standardRef: string;
  severity: SeverityLevel;
  line: number;
  snippet: string;
  message: string;
  recommendation: string;
  status: FindingStatus;
  source: 'Автоматический анализ' | 'Ручная инспекция';
}

export interface TestScenario {
  id: string;
  title: string;
  competency: CompetencyCode;
  category: 'Позитивный' | 'Граничные значения' | 'Обработка ошибок' | 'Производительность и стиль';
  inputDescription: string;
  expectedOutcome: string;
  targetFunction: string;
  inputArgsJson: string;
  expectedField?: string;
  expectedValue?: string | number | boolean;
  expectThrow?: boolean;
  isBuiltIn?: boolean;
}

export interface TestExecutionResult {
  scenarioId: string;
  passedBefore: boolean;
  passedAfter: boolean;
  beforeOutput: string;
  afterOutput: string;
  durationMs: number;
  errorBefore?: string;
  errorAfter?: string;
}

export interface CaseStudyPreset {
  id: string;
  title: string;
  subtitle: string;
  entryFunction: string;
  beforeCode: string;
  afterCode: string;
  testScenarios: TestScenario[];
}

export interface StudentMeta {
  projectTitle: string;
  studentName: string;
  groupName: string;
  supervisorName: string;
  organizationName: string;
  year: string;
  repoUrl: string;
}

export interface SlideContent {
  number: number;
  title: string;
  subtitle: string;
  bullets: string[];
  highlightMetric?: {
    label: string;
    value: string;
    caption: string;
  };
  speakerNotes: string;
}
