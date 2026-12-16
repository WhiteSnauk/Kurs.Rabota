import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Printer,
} from 'lucide-react';
import {
  DefenseContext,
  estimateGostPageCount,
  generateExplanatoryNoteMarkdown,
  generateGitGuideMarkdown,
  generateInspectionProtocolMarkdown,
  generateMetricsReportMarkdown,
  generatePresentationSlides,
} from '../analysis/documentGenerators';
import { generateDocxBlob, generatePptxBlob } from '../analysis/officeExporters';
import { StudentMeta } from '../analysis/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DefensePackageViewProps {
  context: DefenseContext;
  onUpdateMeta: (meta: StudentMeta) => void;
  onExportPdf: () => Promise<void>;
  isExportingPdf: boolean;
  pdfStatusMsg: string | null;
}

type DocTab = 'report' | 'protocol' | 'note' | 'slides' | 'git';

function stripLayoutMarkers(md: string): string {
  return md
    .replace(/<!--\s*TOC_LIST\s*-->\n*/g, '')
    .replace(/<!--\s*\/TOC_LIST\s*-->\n*/g, '')
    .replace(/^(TOC_MAIN|TOC_SECTION|TOC_SECTION_BOLD|TOC_SUB|TOC_SUB2)\|([^|]+)\|(.+)$/gm, (_m, _k, title, page) => {
      return `- ${title} — стр. ${page}`;
    })
    .replace(/<!--\s*TITLE_SIGNATURES\s*-->\n*/g, '\n')
    .replace(/<!--\s*\/TITLE_SIGNATURES\s*-->\n*/g, '\n')
    .replace(/<!--\s*APPENDIX_COVER\s*-->\n*/g, '## ПРИЛОЖЕНИЯ\n\n')
    .replace(/<!--\s*SPACER\s*-->\n*/g, '\n')
    .replace(/<!--\s*PAGE_BREAK\s*-->\n*/g, '\n---\n\n')
    .replace(/<!--\s*CENTER\s*-->\n*/g, '');
}

export const DefensePackageView: React.FC<DefensePackageViewProps> = ({
  context,
  onUpdateMeta,
  onExportPdf,
  isExportingPdf,
  pdfStatusMsg,
}) => {
  const [activeDoc, setActiveDoc] = useState<DocTab>('report');
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [slideIndex, setSlideIndex] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isExportingOffice, setIsExportingOffice] = useState(false);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);

  const reportMd = useMemo(() => generateMetricsReportMarkdown(context), [context]);
  const protocolMd = useMemo(() => generateInspectionProtocolMarkdown(context), [context]);
  const noteMd = useMemo(() => generateExplanatoryNoteMarkdown(context), [context]);
  const estimatedNotePages = useMemo(() => estimateGostPageCount(noteMd), [noteMd]);
  const gitMd = useMemo(() => generateGitGuideMarkdown(context.meta), [context.meta]);
  const slides = useMemo(() => generatePresentationSlides(context), [context]);

  const currentSlide = slides[slideIndex] ?? slides[0];

  const activeMarkdown =
    activeDoc === 'report'
      ? reportMd
      : activeDoc === 'protocol'
      ? protocolMd
      : activeDoc === 'note'
      ? noteMd
      : activeDoc === 'git'
      ? gitMd
      : slides
          .map(
            (s) =>
              `## Слайд ${s.number}. ${s.title}\n*${s.subtitle}*\n\n${s.bullets
                .map((b) => `- ${b}`)
                .join('\n')}\n\n**Текст доклада:** ${s.speakerNotes}\n`
          )
          .join('\n---\n\n');

  const downloadFilename =
    activeDoc === 'report'
      ? 'otchet-metriki-kachestva.md'
      : activeDoc === 'protocol'
      ? 'protokol-inspekcii-koda.md'
      : activeDoc === 'note'
      ? 'poyasnitelnaya-zapiska.md'
      : activeDoc === 'git'
      ? 'git-structure-guide.md'
      : 'prezentaciya-slaydy.md';

  const handleCopy = async () => {
    const plainMd = stripLayoutMarkers(activeMarkdown);
    try {
      await navigator.clipboard.writeText(plainMd);
      setCopiedKey(activeDoc);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = plainMd;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedKey(activeDoc);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleDownload = () => {
    const plainMd = stripLayoutMarkers(activeMarkdown);
    const blob = new Blob([plainMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullNoteDocx = async () => {
    setIsExportingOffice(true);
    setExportStatusMsg(null);
    try {
      const blob = await generateDocxBlob('Пояснительная записка', noteMd, {
        academicGost: true,
      });
      const filename = 'poyasnitelnaya-zapiska.docx';
      triggerBlobDownload(blob, filename);
      setExportStatusMsg(
        `Полный отчёт «${filename}» (~${estimatedNotePages} стр., ГОСТ А4, Times New Roman 14 пт, интервал 1.5, без рамок и колонтитулов) успешно сформирован и загружен.`
      );
    } catch {
      setExportStatusMsg('Не удалось сформировать файл. Попробуйте повторить выгрузку.');
    } finally {
      setIsExportingOffice(false);
    }
  };

  const handleDownloadOffice = async () => {
    setIsExportingOffice(true);
    setExportStatusMsg(null);
    try {
      if (activeDoc === 'slides') {
        const blob = await generatePptxBlob(context);
        const filename = 'prezentaciya-k-zashchite.pptx';
        triggerBlobDownload(blob, filename);
        setExportStatusMsg(`Презентация «${filename}» (10 слайдов) успешно сформирована и загружена.`);
      } else {
        const docTitle =
          activeDoc === 'report'
            ? 'Отчёт о метриках качества'
            : activeDoc === 'protocol'
            ? 'Протокол инспекции кода'
            : activeDoc === 'note'
            ? 'Пояснительная записка'
            : 'Руководство по Git-репозиторию';
        const docxFilename =
          activeDoc === 'report'
            ? 'otchet-metriki-kachestva.docx'
            : activeDoc === 'protocol'
            ? 'protokol-inspekcii-koda.docx'
            : activeDoc === 'note'
            ? 'poyasnitelnaya-zapiska.docx'
            : 'git-structure-guide.docx';

        const blob = await generateDocxBlob(docTitle, activeMarkdown, {
          academicGost: activeDoc === 'note',
        });
        triggerBlobDownload(blob, docxFilename);
        setExportStatusMsg(
          activeDoc === 'note'
            ? `Документ Word «${docxFilename}» (~${estimatedNotePages} стр., ГОСТ А4, Times New Roman 14 пт, без рамок и колонтитулов) успешно сформирован и загружен.`
            : `Документ Word «${docxFilename}» успешно сформирован и загружен.`
        );
      }
    } catch {
      setExportStatusMsg('Не удалось сформировать файл. Попробуйте повторить выгрузку.');
    } finally {
      setIsExportingOffice(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const updateField = (field: keyof StudentMeta, value: string) => {
    onUpdateMeta({
      ...context.meta,
      [field]: value,
    });
  };

  const slideProgressPct = Math.round(((slideIndex + 1) / slides.length) * 100);

  return (
    <div className="space-y-6">
      {/* Highlight Bar for the Full ~30-page GOST Coursework Report */}
      <section className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-900">
            Полный курсовой отчёт — Пояснительная записка (~{estimatedNotePages} стр. по ГОСТ А4)
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Титульный лист, содержание, введение, 5 разделов с таблицами и листингами, заключение, список источников и приложения А–В (Times New Roman 14 пт, интервал 1.5, отступ 1.25 см, без рамок и колонтитулов).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveDoc('note')}
            className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            Открыть в просмотре
          </button>
          <button
            type="button"
            disabled={isExportingOffice}
            onClick={handleDownloadFullNoteDocx}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-70"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Скачать полный отчёт .docx (~{estimatedNotePages} стр.)
          </button>
        </div>
      </section>

      {/* Editable Defense Metadata Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 no-print">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Реквизиты титульного листа и отчётных документов
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Изменения автоматически подставляются в отчёт, протокол инспекции, пояснительную записку и презентацию
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="meta-student" className="block text-xs font-medium text-slate-700 mb-1">
              ФИО студента
            </label>
            <input
              id="meta-student"
              type="text"
              value={context.meta.studentName}
              onChange={(e) => updateField('studentName', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="meta-group" className="block text-xs font-medium text-slate-700 mb-1">
              Учебная группа
            </label>
            <input
              id="meta-group"
              type="text"
              value={context.meta.groupName}
              onChange={(e) => updateField('groupName', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="meta-supervisor" className="block text-xs font-medium text-slate-700 mb-1">
              Руководитель работы
            </label>
            <input
              id="meta-supervisor"
              type="text"
              value={context.meta.supervisorName}
              onChange={(e) => updateField('supervisorName', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="meta-org" className="block text-xs font-medium text-slate-700 mb-1">
              Учебное заведение
            </label>
            <input
              id="meta-org"
              type="text"
              value={context.meta.organizationName}
              onChange={(e) => updateField('organizationName', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="meta-repo" className="block text-xs font-medium text-slate-700 mb-1">
              Ссылка на репозиторий Git
            </label>
            <input
              id="meta-repo"
              type="text"
              value={context.meta.repoUrl}
              onChange={(e) => updateField('repoUrl', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="meta-year" className="block text-xs font-medium text-slate-700 mb-1">
              Год защиты
            </label>
            <input
              id="meta-year"
              type="text"
              value={context.meta.year}
              onChange={(e) => updateField('year', e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </section>

      {/* Document Tabs & Export Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'report', label: 'Отчёт о метриках' },
                { id: 'protocol', label: 'Протокол инспекции' },
                { id: 'note', label: `Пояснительная записка (~${estimatedNotePages} стр.)` },
                { id: 'slides', label: 'Презентация' },
                { id: 'git', label: 'Git' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDoc(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeDoc === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {activeDoc !== 'slides' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mr-1">
                <button
                  type="button"
                  onClick={() => setViewMode('formatted')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'formatted'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Оформленный вид
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'raw'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Markdown
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === activeDoc ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === activeDoc ? 'Скопировано' : 'Копировать Markdown'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать .md
            </button>
            <button
              type="button"
              disabled={isExportingOffice}
              onClick={handleDownloadOffice}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
            >
              {isExportingOffice ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Формируем файл...
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {activeDoc === 'slides' ? 'Скачать .pptx' : 'Скачать .docx (Word)'}
                </>
              )}
            </button>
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
                  Скачать PDF (код + инспекция)
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Печать
            </button>
          </div>
        </div>

        {(exportStatusMsg || pdfStatusMsg) && (
          <div
            role="status"
            aria-live="polite"
            className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2 text-xs font-medium text-emerald-900 no-print"
          >
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{pdfStatusMsg ?? exportStatusMsg}</span>
          </div>
        )}

        {/* Document Content */}
        {activeDoc === 'slides' ? (
          <div className="p-6 space-y-6">
            {/* Widescreen Presentation Stage */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              {/* Slide Top Accent Strip */}
              <div className="bg-slate-900 text-slate-200 px-6 md:px-10 py-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap">
                  Слайд {currentSlide.number} из {slides.length}
                </span>
                <span className="text-xs text-slate-300">
                  {context.meta.studentName} · {context.meta.groupName}
                </span>
              </div>

              <div className="h-1 w-full bg-slate-100">
                <div
                  className="h-full bg-blue-700 transition-[width] duration-300"
                  style={{ width: `${slideProgressPct}%` }}
                />
              </div>

              <div className="p-6 md:p-10 min-h-[340px] flex flex-col justify-between bg-slate-50/40">
                <div>
                  <h3 className="text-xl md:text-2xl font-bold text-slate-900 leading-snug max-w-3xl">
                    {currentSlide.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">{currentSlide.subtitle}</p>

                  <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <ul
                      className={`${
                        currentSlide.highlightMetric ? 'lg:col-span-8' : 'lg:col-span-12'
                      } space-y-3 text-sm text-slate-800 list-disc pl-5`}
                    >
                      {currentSlide.bullets.map((bullet, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {bullet}
                        </li>
                      ))}
                    </ul>

                    {currentSlide.highlightMetric && (
                      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
                        <p className="text-xs font-medium text-slate-500">
                          {currentSlide.highlightMetric.label}
                        </p>
                        <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-700">
                          {currentSlide.highlightMetric.value}
                        </p>
                        <p className="mt-1.5 text-xs text-slate-500">
                          {currentSlide.highlightMetric.caption}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">Речь выступающего: </span>
                  {currentSlide.speakerNotes}
                </div>
              </div>
            </div>

            {/* Slide Navigation */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={slideIndex === 0}
                  onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Предыдущий слайд
                </button>
                <button
                  type="button"
                  disabled={slideIndex === slides.length - 1}
                  onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Следующий слайд
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {slides.map((s, idx) => (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Перейти к слайду ${s.number}`}
                    className={`w-8 h-8 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors cursor-pointer ${
                      idx === slideIndex
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {s.number}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : viewMode === 'formatted' ? (
          <div className="p-6 md:p-8 bg-white">
            <MarkdownRenderer markdown={activeMarkdown} />
          </div>
        ) : (
          <div className="p-6">
            <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-5 overflow-x-auto">
              {activeMarkdown}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
};
