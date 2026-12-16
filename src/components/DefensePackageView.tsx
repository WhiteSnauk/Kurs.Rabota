import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Printer,
} from 'lucide-react';
import {
  DefenseContext,
  generateExplanatoryNoteMarkdown,
  generateGitGuideMarkdown,
  generateInspectionProtocolMarkdown,
  generateMetricsReportMarkdown,
  generatePresentationSlides,
} from '../analysis/documentGenerators';
import { StudentMeta } from '../analysis/types';

interface DefensePackageViewProps {
  context: DefenseContext;
  onUpdateMeta: (meta: StudentMeta) => void;
}

type DocTab = 'report' | 'protocol' | 'note' | 'slides' | 'git';

export const DefensePackageView: React.FC<DefensePackageViewProps> = ({
  context,
  onUpdateMeta,
}) => {
  const [activeDoc, setActiveDoc] = useState<DocTab>('report');
  const [slideIndex, setSlideIndex] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const reportMd = useMemo(() => generateMetricsReportMarkdown(context), [context]);
  const protocolMd = useMemo(() => generateInspectionProtocolMarkdown(context), [context]);
  const noteMd = useMemo(() => generateExplanatoryNoteMarkdown(context), [context]);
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
    try {
      await navigator.clipboard.writeText(activeMarkdown);
      setCopiedKey(activeDoc);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Fallback textarea copy if clipboard API is restricted
      const el = document.createElement('textarea');
      el.value = activeMarkdown;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedKey(activeDoc);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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

  return (
    <div className="space-y-6">
      {/* Editable Defense Metadata Form */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Реквизиты титульного листа и отчётных документов
            </h2>
            <p className="text-xs text-slate-500">
              Изменения автоматически подставляются в отчёт, протокол инспекции, пояснительную записку и презентацию
            </p>
          </div>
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </section>

      {/* Document Tabs & Export Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden print-container">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 no-print">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
            {(
              [
                { id: 'report', label: 'Отчёт о метриках' },
                { id: 'protocol', label: 'Протокол инспекции' },
                { id: 'note', label: 'Пояснительная записка' },
                { id: 'slides', label: 'Презентация' },
                { id: 'git', label: 'Git' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDoc(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeDoc === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать .md
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Печать / PDF
            </button>
          </div>
        </div>

        {/* Document Content */}
        {activeDoc === 'slides' ? (
          <div className="p-6 space-y-6">
            {/* Interactive Slide Frame */}
            <div className="border border-slate-200 rounded-lg bg-slate-50 p-6 md:p-10 min-h-[380px] flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span className="whitespace-nowrap">Слайд {currentSlide.number} из {slides.length}</span>
                  <span>{context.meta.studentName} · {context.meta.groupName}</span>
                </div>

                <h3 className="mt-4 text-xl md:text-2xl font-semibold text-slate-900 leading-snug max-w-3xl">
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
                    <div className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-5">
                      <p className="text-xs font-medium text-slate-500">
                        {currentSlide.highlightMetric.label}
                      </p>
                      <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-blue-700">
                        {currentSlide.highlightMetric.value}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-500">
                        {currentSlide.highlightMetric.caption}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Речь выступающего: </span>
                {currentSlide.speakerNotes}
              </div>
            </div>

            {/* Slide Navigation */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={slideIndex === 0}
                  onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Предыдущий слайд
                </button>
                <button
                  type="button"
                  disabled={slideIndex === slides.length - 1}
                  onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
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
                    className={`w-8 h-8 text-xs font-mono tabular-nums font-medium rounded border transition-colors cursor-pointer ${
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
        ) : (
          <div className="p-6">
            <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-5 overflow-x-auto">
              {activeMarkdown}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
};
