import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCodeMetrics, compareMetrics } from './metricsEngine';
import { inspectCode } from './inspectionEngine';
import { CASE_STUDY_PRESETS } from './presets';
import { runTestScenarios, estimateBranchCoverage } from './testRunner';
import {
  generateExplanatoryNoteMarkdown,
  generateMetricsReportMarkdown,
} from './documentGenerators';
import { generateDocxUint8Array, generatePptxUint8Array } from './officeExporters';

test('metricsEngine accurately measures Before vs After complexity and maintainability improvement', () => {
  const orderPreset = CASE_STUDY_PRESETS[0];
  const before = analyzeCodeMetrics(orderPreset.beforeCode);
  const after = analyzeCodeMetrics(orderPreset.afterCode);

  assert.equal(before.functionCount, 1, 'Before version should have 1 monolithic function');
  assert.ok(after.functionCount >= 4, 'After version should decompose into >= 4 functions');
  assert.ok(
    before.maxCyclomaticComplexity > 12,
    `Expected high complexity before, got ${before.maxCyclomaticComplexity}`
  );
  assert.ok(
    after.maxCyclomaticComplexity <= 8,
    `Expected low max complexity after, got ${after.maxCyclomaticComplexity}`
  );
  assert.ok(
    after.maxNestingDepth < before.maxNestingDepth,
    'Nesting depth must decrease after refactoring'
  );
  assert.ok(
    after.maintainabilityIndex > before.maintainabilityIndex,
    'Maintainability Index must improve after refactoring'
  );

  const deltas = compareMetrics(before, after);
  const mcCabeDelta = deltas.find((d) => d.key === 'maxCyclomaticComplexity');
  assert.ok(mcCabeDelta && mcCabeDelta.improved === true);
});

test('metricsEngine ignores decision keywords inside comments and string literals', () => {
  const sample = `
/**
 * if (fake) while (fake) && ||
 */
function pureAdd(a, b) {
  const msg = "if else && || ? :";
  return a + b;
}
`;
  const m = analyzeCodeMetrics(sample);
  assert.equal(m.functionCount, 1);
  assert.equal(m.maxCyclomaticComplexity, 1);
  assert.equal(m.maxNestingDepth, 0);
});

test('inspectionEngine detects standard violations in legacy code and clears them in refactored code', () => {
  const orderPreset = CASE_STUDY_PRESETS[0];
  const beforeFindings = inspectCode(orderPreset.beforeCode);
  const afterFindings = inspectCode(orderPreset.afterCode);

  const ruleIdsBefore = new Set(beforeFindings.map((f) => f.ruleId));
  assert.ok(ruleIdsBefore.has('ST-01'), 'Should detect oversized function');
  assert.ok(ruleIdsBefore.has('ST-02'), 'Should detect high McCabe complexity');
  assert.ok(ruleIdsBefore.has('ST-04'), 'Should detect loose equality ==');
  assert.ok(ruleIdsBefore.has('ST-05'), 'Should detect var usage');
  assert.ok(ruleIdsBefore.has('ST-07'), 'Should detect swallowing catch');
  assert.ok(ruleIdsBefore.has('ST-10'), 'Should detect console.log');

  const criticalAfter = afterFindings.filter((f) => f.severity === 'Критический');
  assert.equal(criticalAfter.length, 0, 'After code should have zero critical findings');
});

test('testRunner executes all built-in scenarios on After code with 100% pass rate', () => {
  for (const preset of CASE_STUDY_PRESETS) {
    const results = runTestScenarios(
      preset.beforeCode,
      preset.afterCode,
      preset.testScenarios
    );
    assert.equal(results.length, preset.testScenarios.length);
    for (const res of results) {
      assert.equal(
        res.passedAfter,
        true,
        `Scenario ${res.scenarioId} in preset ${preset.id} failed on After code: ${res.errorAfter ?? ''}`
      );
    }

    const beforeMetrics = analyzeCodeMetrics(preset.beforeCode);
    const afterMetrics = analyzeCodeMetrics(preset.afterCode);
    const covBefore = estimateBranchCoverage(
      beforeMetrics.totalCyclomaticComplexity,
      results.length,
      results.filter((r) => r.passedBefore).length
    );
    const covAfter = estimateBranchCoverage(
      afterMetrics.totalCyclomaticComplexity,
      results.length,
      results.filter((r) => r.passedAfter).length
    );
    assert.ok(covAfter >= covBefore, 'Coverage or pass ratio should be maintained or improved');
  }
});

test('officeExporters generate valid OpenXML .docx and .pptx binary archives', async () => {
  const preset = CASE_STUDY_PRESETS[0];
  const beforeMetrics = analyzeCodeMetrics(preset.beforeCode);
  const afterMetrics = analyzeCodeMetrics(preset.afterCode);
  const deltas = compareMetrics(beforeMetrics, afterMetrics);
  const beforeFindings = inspectCode(preset.beforeCode);
  const afterFindings = inspectCode(preset.afterCode);
  const testResults = runTestScenarios(preset.beforeCode, preset.afterCode, preset.testScenarios);

  const ctx = {
    presetTitle: preset.title,
    meta: {
      projectTitle: 'Тема 6',
      studentName: 'Иванов Алексей Сергеевич',
      groupName: 'ИСП-401',
      supervisorName: 'Петрова Е. В.',
      organizationName: 'Колледж ИТ',
      year: '2026',
      repoUrl: 'https://github.com/student/repo',
    },
    beforeMetrics,
    afterMetrics,
    deltas,
    beforeFindings,
    afterFindings,
    manualFindings: [],
    scenarios: preset.testScenarios,
    testResults,
    coverageBefore: 30,
    coverageAfter: 85,
  };

  const reportMd = generateMetricsReportMarkdown(ctx);
  const noteMd = generateExplanatoryNoteMarkdown(ctx);

  const reportDocx = await generateDocxUint8Array('Отчёт о метриках', reportMd);
  const noteDocx = await generateDocxUint8Array('Пояснительная записка', noteMd);
  const pptxBytes = await generatePptxUint8Array(ctx);

  // OOXML files (.docx and .pptx) are ZIP archives starting with PK (0x50, 0x4B)
  assert.ok(reportDocx.length > 1000, 'Report DOCX should be non-empty');
  assert.equal(reportDocx[0], 0x50);
  assert.equal(reportDocx[1], 0x4b);

  assert.ok(noteDocx.length > 1000, 'Explanatory note DOCX should be non-empty');
  assert.equal(noteDocx[0], 0x50);
  assert.equal(noteDocx[1], 0x4b);

  assert.ok(pptxBytes.length > 5000, 'Presentation PPTX should be non-empty');
  assert.equal(pptxBytes[0], 0x50);
  assert.equal(pptxBytes[1], 0x4b);
});
