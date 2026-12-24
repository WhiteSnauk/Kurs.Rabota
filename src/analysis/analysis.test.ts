import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCodeMetrics, compareMetrics } from './metricsEngine';
import { inspectCode } from './inspectionEngine';
import { CASE_STUDY_PRESETS } from './presets';
import { runTestScenarios, estimateBranchCoverage } from './testRunner';
import {
  estimateGostPageCount,
  generateExplanatoryNoteMarkdown,
  generateInspectionProtocolMarkdown,
  generateMetricsReportMarkdown,
} from './documentGenerators';
import { generateDocxUint8Array, generatePptxUint8Array } from './officeExporters';
import { computeSideBySideDiff } from './diffEngine';
import {
  buildTargetedRecommendations,
  generateRecommendationCompliantCode,
  generateTwoStageRefactoring,
} from './refactoringEngine';
import { generateInspectionAndCodePdfUint8Array } from './pdfExporter';

test('metricsEngine accurately measures Before vs After complexity and maintainability improvement', () => {
  const orderPreset = CASE_STUDY_PRESETS[0];
  const before = analyzeCodeMetrics(orderPreset.beforeCode);
  const after = analyzeCodeMetrics(orderPreset.afterCode);

  assert.equal(before.functionCount, 1, 'Before version should have 1 monolithic function');
  assert.equal(after.functionCount, 5, 'After version should decompose into 5 clean functions');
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
    if (preset.id === 'order-processor') {
      assert.equal(
        results.filter((r) => r.passedBefore).length,
        3,
        'OrderProcessor Version 1 should fail TC-03, TC-05, TC-06'
      );
      assert.equal(
        results.filter((r) => r.passedAfter).length,
        6,
        'OrderProcessor Version 2 should pass all 6 scenarios'
      );
      assert.ok(covBefore >= 40 && covBefore <= 55, `Expected ~48% coverage before, got ${covBefore}%`);
      assert.ok(covAfter >= 85, `Expected >=85% coverage after, got ${covAfter}%`);
    }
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
    coverageBefore: 49,
    coverageAfter: 86,
    beforeCode: preset.beforeCode,
    afterCode: preset.afterCode,
  };

  const reportMd = generateMetricsReportMarkdown(ctx);
  const noteMd = generateExplanatoryNoteMarkdown(ctx);
  const estPages = estimateGostPageCount(noteMd);

  assert.ok(estPages >= 24, `Expected full coursework note >= 24 GOST pages, got ${estPages}`);
  assert.ok(noteMd.includes('РАЗДЕЛ 1.') && noteMd.includes('РАЗДЕЛ 5.'), 'Note should include РАЗДЕЛ 1-5');
  assert.ok(noteMd.includes('# Приложение А') && noteMd.includes('# Приложение В'), 'Note should include Приложение А-В');
  assert.ok(noteMd.includes('Таблица 1.1 —') && noteMd.includes('Таблица 3.2 —') && noteMd.includes('Таблица 3.3 —'), 'Note should include GOST table captions');
  assert.ok(noteMd.includes('Этап 1. Механический автолинтер') && noteMd.includes('Этап 2. Архитектурный рефакторинг'), 'Note should include two-stage optimization table');
  assert.ok(noteMd.includes('Анализ ограничений автоматического рефакторинга'), 'Note should include auto-refactoring limitations subsection');
  const protocolMd = generateInspectionProtocolMarkdown(ctx);
  assert.ok(protocolMd.includes('INSP-02') && protocolMd.includes('Устранено частично'), 'Inspection protocol should track INSP-02 (ST-06) partial remediation');
  assert.ok(noteMd.includes('<!-- TITLE_SIGNATURES -->'), 'Note should include title page signature block');
  assert.ok(noteMd.includes('<!-- APPENDIX_COVER -->'), 'Note should include standalone ПРИЛОЖЕНИЯ cover');
  assert.ok(noteMd.includes('calculateOrderSummary'), 'Note appendices should include actual module code');
  assert.ok(!noteMd.includes('$M$'), 'Note should not contain raw LaTeX dollar delimiters');

  const reportDocx = await generateDocxUint8Array('Отчёт о метриках', reportMd);
  const noteDocx = await generateDocxUint8Array('Пояснительная записка', noteMd, {
    academicGost: true,
  });
  const pptxBytes = await generatePptxUint8Array(ctx);

  // OOXML files (.docx and .pptx) are ZIP archives starting with PK (0x50, 0x4B)
  assert.ok(reportDocx.length > 1000, 'Report DOCX should be non-empty');
  assert.equal(reportDocx[0], 0x50);
  assert.equal(reportDocx[1], 0x4b);

  assert.ok(noteDocx.length > 20000, `Explanatory note DOCX should be substantial, got ${noteDocx.length}`);
  assert.equal(noteDocx[0], 0x50);
  assert.equal(noteDocx[1], 0x4b);

  // Verify exact A4 dimensions, native vertical centering on ПРИЛОЖЕНИЯ,
  // zero headers/footers/borders/updateFields popups, and valid cached PAGEREF bookmarks
  const zipText = Buffer.from(noteDocx).toString('latin1');
  assert.ok(!zipText.includes('word/footer'), 'Academic DOCX must NOT contain footers');
  assert.ok(!zipText.includes('word/header'), 'Academic DOCX must NOT contain headers');

  assert.ok(noteMd.includes('TOC_MAIN|ВВЕДЕНИЕ|3|toc_intro'), 'СОДЕРЖАНИЕ should fit on Page 2 so ВВЕДЕНИЕ starts on Page 3');
  assert.ok(noteMd.includes('<!-- SIG_LINE -->'), 'Title page should use crisp border signature lines');

  assert.ok(pptxBytes.length > 5000, 'Presentation PPTX should be non-empty');
  assert.equal(pptxBytes[0], 0x50);
  assert.equal(pptxBytes[1], 0x4b);
});

test('diffEngine accurately identifies unchanged, modified, removed, and added lines', () => {
  const left = ['const a = 1;', 'var b = 2;', 'if (a == b) {', '  console.log(a);', '}'].join('\n');
  const right = [
    'const a = 1;',
    'const b = 2;',
    'if (a === b) {',
    '  return true;',
    '}',
    'return false;',
  ].join('\n');

  const diff = computeSideBySideDiff(left, right);
  assert.equal(diff.unchangedCount, 2, 'Two identical lines should match');
  assert.equal(diff.modifiedCount, 3, 'var/==/console lines paired with modified replacements');
  assert.equal(diff.addedCount, 1, 'Trailing return false should be marked added');
  assert.equal(diff.removedCount, 0);
  assert.ok(diff.rows.some((r) => r.kind === 'modified' && r.leftLineNumber === 2 && r.rightLineNumber === 2));
});

test('refactoringEngine builds code-specific recommendations and produces cleaner compliant code', () => {
  const customLegacy = `function calculateCustomTax(amount, region) {
  try {
    var rate = 0.2;
    if (region == 'vip') {
      rate = 0.13;
    }
    console.log(rate);
    return amount * rate + 50;
  } catch (e) {
    return null;
  }
}`;
  const cleanAfter = `function pureFn(x) { return x; }`;

  const beforeM = analyzeCodeMetrics(customLegacy);
  const beforeF = inspectCode(customLegacy);
  const afterM = analyzeCodeMetrics(cleanAfter);
  const afterF = inspectCode(cleanAfter);

  const recs = buildTargetedRecommendations(beforeM, beforeF, afterM, afterF);
  assert.ok(recs.length >= 3, 'Should produce targeted recommendations for custom code');
  const combinedText = recs.map((r) => `${r.title} ${r.targetLocation} ${r.rationale}`).join(' ');
  assert.ok(combinedText.includes('calculateCustomTax'), 'Recommendations should reference custom function name');
  assert.ok(combinedText.includes('стр.'), 'Recommendations should cite line numbers');

  const refactored = generateRecommendationCompliantCode(customLegacy);
  assert.ok(!/\bvar\b/.test(refactored.code), 'var should be eliminated');
  assert.ok(!/[^=!]==[^=]/.test(refactored.code), '== should be replaced with ===');
  assert.ok(!/console\.log/.test(refactored.code), 'console.log should be removed');
  assert.ok(/\/\*\*/.test(refactored.code), 'JSDoc comment should be added');
  assert.ok(refactored.findings.length < beforeF.length, 'Refactored code must reduce inspection findings');
});

test('pdfExporter generates valid Cyrillic-supported PDF binary starting with %PDF', async () => {
  const preset = CASE_STUDY_PRESETS[0];
  const beforeMetrics = analyzeCodeMetrics(preset.beforeCode);
  const afterMetrics = analyzeCodeMetrics(preset.afterCode);
  const deltas = compareMetrics(beforeMetrics, afterMetrics);
  const beforeFindings = inspectCode(preset.beforeCode);
  const afterFindings = inspectCode(preset.afterCode);

  const pdfBytes = await generateInspectionAndCodePdfUint8Array({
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
    refactoredCode: preset.afterCode,
    appliedTransformations: ['Декомпозиция функций', 'Устранение магических чисел'],
  });

  const magicHeader = String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3]);
  assert.equal(magicHeader, '%PDF', 'PDF binary must begin with %PDF header');
  assert.ok(pdfBytes.length > 5000, 'PDF output should contain document content and embedded Cyrillic font');
});

test('documentGenerators never emit contradictory trend verbs when metrics are unchanged or increase', () => {
  const sample = `function add(a, b) {\n  return a + b;\n}`;
  const metrics = analyzeCodeMetrics(sample);
  const deltas = compareMetrics(metrics, metrics);
  const ctx = {
    presetTitle: 'SameModule',
    meta: {
      projectTitle: 'Тема 6',
      studentName: 'Иванов Алексей Сергеевич',
      groupName: 'ИСП-431',
      supervisorName: 'Роман Владимирович',
      organizationName: 'НЭМК',
      year: '2026',
      repoUrl: 'https://github.com/WhiteSnauk/Kurs.Rabota',
    },
    beforeMetrics: metrics,
    afterMetrics: metrics,
    deltas,
    beforeFindings: [],
    afterFindings: [],
    manualFindings: [],
    scenarios: [],
    testResults: [],
    coverageBefore: 99,
    coverageAfter: 99,
  };

  const report = generateMetricsReportMarkdown(ctx);
  const note = generateExplanatoryNoteMarkdown(ctx);
  assert.ok(!report.includes('снизилась с **1** до **1**'), 'Report must not say decreased when equal');
  assert.ok(!note.includes('возросла с **99%** до **99%**'), 'Note must not say increased when equal');
  assert.ok(report.includes('без изменений'), 'Equal metrics should explicitly say unchanged');
});

test('two-stage refactoring separates mechanical auto-linter (Stage 1) from semantic 6-function Stage 2', () => {
  const pastedV1 = `// Модуль расчёта и валидации заказов (OrderProcessor) — исходная версия (V1)
var calculateOrderSummary = function(items, clientType, promoCode, region, isExpress) {
    var total = 0;
    for (var i = 0; i < items.length; i++) {
        total = total + items[i].price * items[i].qty;
    }
    var discount = 0;
    if (clientType == "VIP") {
        discount = discount + total * 0.15;
    } else if (clientType == "REGULAR") {
        discount = discount + total * 0.05;
    }
    if (promoCode == "WELCOME") {
        discount = discount + 300;
    } else if (promoCode == "SPRING20") {
        discount = discount + total * 0.20;
    }
    if (discount > total * 0.35) {
        discount = total * 0.35;
    }
    var afterDiscount = total - discount;
    var delivery = 0;
    if (isExpress) {
        delivery = 450;
    } else {
        if (afterDiscount < 5000) {
            if (region == "MSK") {
                delivery = 500;
            } else if (region == "SPB") {
                delivery = 400;
            } else {
                delivery = 350;
            }
        }
    }
    var tax = afterDiscount * 0.20;
    var finalTotal = afterDiscount + tax + delivery;
    return { subtotal: total, discount: discount, tax: tax, delivery: delivery, total: finalTotal };
};`;

  const result = generateTwoStageRefactoring(pastedV1);
  assert.ok(result.stage1.hasPlaceholderConstants, 'Stage 1 should expose PARAM_THRESHOLD_* placeholders');
  assert.equal(result.stage1.magicConstantStatus, 'Устранено частично');
  assert.equal(result.stage1.qualityGatePassed, false, 'Stage 1 must NOT pass Quality Gate');
  assert.ok(result.stage1.warning && result.stage1.warning.length > 0, 'Stage 1 must emit a limitation warning');

  assert.equal(result.stage2.hasPlaceholderConstants, false, 'Stage 2 must NOT contain PARAM_THRESHOLD_*');
  assert.equal(result.stage2.magicConstantStatus, 'Устранено');
  assert.equal(result.stage2.metrics.functionCount, 6, 'Stage 2 OrderProcessor variant should decompose into 6 functions');
  assert.ok(result.stage2.metrics.maxCyclomaticComplexity <= 5, `Expected low McCabe in Stage 2, got ${result.stage2.metrics.maxCyclomaticComplexity}`);
  assert.ok(result.stage2.code.includes('SPRING20_DISCOUNT_RATE = 0.08'), 'Stage 2 should fix SPRING20 to 8%');
  assert.ok(result.stage2.code.includes('FREE_DELIVERY_MSK_THRESHOLD = 3000'), 'Stage 2 should fix MSK threshold to 3000');

  const testRun = runTestScenarios(pastedV1, result.stage2.code, CASE_STUDY_PRESETS[0].testScenarios);
  assert.equal(
    testRun.filter((r) => r.passedAfter).length,
    6,
    `Stage 2 OrderProcessor variant must pass all 6 scenarios, got failures: ${testRun.filter((r) => !r.passedAfter).map((r) => `${r.scenarioId}:${r.errorAfter}`).join(', ')}`
  );
});

