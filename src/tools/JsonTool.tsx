import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Download,
  FileCode2,
  Minimize2,
  ArrowDownAZ,
  Trash2,
  WrapText,
} from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

const SAMPLE_JSON = JSON.stringify(
  {
    project: 'ورشة المطور',
    environment: 'production',
    features: ['json-formatter', 'diff-checker', 'jwt-decoder', 'regex-tester'],
    metrics: {
      dailyActiveUsers: 1420,
      offlineReady: true,
      avgParseMs: 0.42,
    },
    maintainer: {
      name: 'أحمد حسن',
      role: 'Senior Engineer',
      links: null,
    },
  },
  null,
  2
);

type IndentOption = 2 | 4 | 'tab';
type ViewMode = 'code' | 'tree';

function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeys);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    return Object.fromEntries(entries.map(([k, v]) => [k, sortObjectKeys(v)]));
  }
  return value;
}

function measureJsonStats(value: unknown): { keys: number; maxDepth: number; items: number } {
  let keys = 0;
  let maxDepth = 0;
  let items = 0;

  function walk(node: unknown, depth: number) {
    if (depth > maxDepth) maxDepth = depth;
    if (Array.isArray(node)) {
      items += node.length;
      for (const el of node) {
        walk(el, depth + 1);
      }
    } else if (node !== null && typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      keys += entries.length;
      for (const [, v] of entries) {
        walk(v, depth + 1);
      }
    }
  }

  walk(value, 0);
  return { keys, maxDepth, items };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface TreeNodeProps {
  name?: string;
  value: unknown;
  depth?: number;
}

function JsonTreeNode({ name, value, depth = 0 }: TreeNodeProps) {
  const isObject = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);
  const [expanded, setExpanded] = useState(depth < 2);

  if (!isObject) {
    let valClass = 'text-emerald-700 dark:text-emerald-400';
    let rendered = String(value);
    if (typeof value === 'string') {
      rendered = `"${value}"`;
      valClass = 'text-emerald-700 dark:text-emerald-400';
    } else if (typeof value === 'number') {
      valClass = 'text-blue-700 dark:text-sky-400';
    } else if (typeof value === 'boolean') {
      valClass = 'text-amber-700 dark:text-amber-400';
    } else if (value === null) {
      valClass = 'text-slate-500 dark:text-slate-400 italic';
    }

    return (
      <div className="flex items-baseline gap-1.5 py-0.5 font-mono text-[13px] leading-relaxed" dir="ltr">
        {name !== undefined && (
          <>
            <span className="text-slate-800 dark:text-slate-200 font-medium">"{name}"</span>
            <span className="text-slate-400">:</span>
          </>
        )}
        <span className={`${valClass} break-all`}>{rendered}</span>
      </div>
    );
  }

  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';

  return (
    <div className="font-mono text-[13px] leading-relaxed" dir="ltr">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded px-1 -mx-1 transition-colors cursor-pointer text-left w-full"
      >
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronLeft className="w-3.5 h-3.5 text-slate-400 rotate-180 shrink-0" aria-hidden="true" />
        )}
        {name !== undefined && (
          <>
            <span className="text-slate-800 dark:text-slate-200 font-medium">"{name}"</span>
            <span className="text-slate-400">:</span>
          </>
        )}
        <span className="text-slate-500 dark:text-slate-400">{openBracket}</span>
        {!expanded && (
          <span className="text-slate-500 dark:text-slate-400 text-xs mx-1">
            {entries.length} {isArray ? 'items' : 'keys'} {closeBracket}
          </span>
        )}
      </button>
      {expanded && (
        <div className="pl-5 border-l border-slate-200 dark:border-slate-800 ml-1.5">
          {entries.length === 0 ? (
            <div className="py-0.5 text-slate-400 text-xs italic">فارغ</div>
          ) : (
            entries.map(([k, v]) => (
              <JsonTreeNode
                key={k}
                name={isArray ? undefined : k}
                value={v}
                depth={depth + 1}
              />
            ))
          )}
          <div className="text-slate-500 dark:text-slate-400 py-0.5">{closeBracket}</div>
        </div>
      )}
    </div>
  );
}

export function JsonTool() {
  const [input, setInput] = useState<string>(SAMPLE_JSON);
  const [indent, setIndent] = useState<IndentOption>(2);
  const [viewMode, setViewMode] = useState<ViewMode>('code');
  const [escapeNote, setEscapeNote] = useState<string>('');

  const analysis = useMemo(() => {
    const trimmed = input.trim();
    if (!trimmed) {
      return { valid: false, empty: true, parsed: null as unknown, error: '', bytes: 0 };
    }
    const bytes = new TextEncoder().encode(input).length;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return { valid: true, empty: false, parsed, error: '', bytes };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'صيغة JSON غير صالحة';
      return { valid: false, empty: false, parsed: null as unknown, error: message, bytes };
    }
  }, [input]);

  const stats = useMemo(() => {
    if (!analysis.valid) return null;
    return measureJsonStats(analysis.parsed);
  }, [analysis]);

  const indentValue = indent === 'tab' ? '\t' : indent;

  const formattedOutput = useMemo(() => {
    if (!analysis.valid) return '';
    return JSON.stringify(analysis.parsed, null, indentValue);
  }, [analysis, indentValue]);

  const handleFormat = () => {
    if (!analysis.valid) return;
    setInput(JSON.stringify(analysis.parsed, null, indentValue));
    setEscapeNote('');
  };

  const handleMinify = () => {
    if (!analysis.valid) return;
    setInput(JSON.stringify(analysis.parsed));
    setEscapeNote('');
  };

  const handleSortKeys = () => {
    if (!analysis.valid) return;
    setInput(JSON.stringify(sortObjectKeys(analysis.parsed), null, indentValue));
    setEscapeNote('');
  };

  const handleEscape = () => {
    if (!input) return;
    setEscapeNote(JSON.stringify(input));
  };

  const handleUnescape = () => {
    try {
      const unescaped = JSON.parse(input.trim());
      if (typeof unescaped === 'string') {
        setInput(unescaped);
        setEscapeNote('');
      }
    } catch {
      // Ignore if input is not an escaped JSON string
    }
  };

  const handleDownload = () => {
    const content = analysis.valid ? formattedOutput : input;
    if (!content) return;
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'formatted.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleFormat}
            disabled={!analysis.valid}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تنسيق</span>
          </button>
          <button
            type="button"
            onClick={handleMinify}
            disabled={!analysis.valid}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ضغط</span>
          </button>
          <button
            type="button"
            onClick={handleSortKeys}
            disabled={!analysis.valid}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownAZ className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ترتيب المفاتيح</span>
          </button>
          <button
            type="button"
            onClick={handleEscape}
            disabled={!input}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <WrapText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تحويل لنص مُهرّب</span>
          </button>
          <button
            type="button"
            onClick={handleUnescape}
            disabled={!input.trim().startsWith('"')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>فك التهريب</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
            role="group"
            aria-label="المسافة البادئة"
          >
            {([2, 4, 'tab'] as IndentOption[]).map((opt) => (
              <button
                key={String(opt)}
                type="button"
                onClick={() => setIndent(opt)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  indent === opt
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt === 'tab' ? 'Tab' : `${opt} مسافات`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setInput(SAMPLE_JSON);
              setEscapeNote('');
            }}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            مثال جاهز
          </button>
          <button
            type="button"
            onClick={() => {
              setInput('');
              setEscapeNote('');
            }}
            disabled={!input}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="مسح المحتوى"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Status metadata line (zero-pill unboxed) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          {analysis.empty ? (
            <span>بانتظار إدخال نص JSON</span>
          ) : analysis.valid ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>صيغة صالحة</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>خطأ في الصياغة</span>
            </span>
          )}
          {!analysis.empty && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(analysis.bytes)}</span>
            </>
          )}
          {stats && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{stats.keys} مفتاح</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{stats.items} عنصر</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">العمق {stats.maxDepth}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
            role="group"
            aria-label="طريقة العرض"
          >
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'code'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              محرر الكود
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'tree'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              عرض شجري
            </button>
          </div>
          <CopyButton text={analysis.valid ? formattedOutput : input} label="نسخ الناتج" />
          <button
            type="button"
            onClick={handleDownload}
            disabled={!input}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تنزيل</span>
          </button>
        </div>
      </div>

      {/* Main Editor / Output Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">المدخل</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {input ? input.split('\n').length : 0} سطر
            </span>
          </div>
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setEscapeNote('');
            }}
            spellCheck={false}
            placeholder='{"hello": "world"}'
            className="code-input code-scroll w-full flex-1 min-h-[400px] p-4 text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
            aria-label="حقل إدخال JSON"
          />
        </div>

        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {viewMode === 'tree' ? 'الشجرة التفاعلية' : 'الناتج المنسّق'}
            </span>
            <CopyButton
              text={analysis.valid ? formattedOutput : ''}
              label="نسخ"
              variant="subtle"
              disabled={!analysis.valid}
            />
          </div>

          <div className="code-scroll flex-1 min-h-[400px] max-h-[560px] overflow-auto p-4">
            {analysis.empty ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400 py-12">
                <p>الصق بيانات JSON في المحرر أو اضغط على «مثال جاهز» للبدء.</p>
              </div>
            ) : !analysis.valid ? (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-300 space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>تعذّر تحليل JSON</span>
                </div>
                <p className="font-mono text-xs leading-relaxed break-words" dir="ltr">
                  {analysis.error}
                </p>
              </div>
            ) : viewMode === 'tree' ? (
              <JsonTreeNode value={analysis.parsed} />
            ) : (
              <pre
                className="font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre"
                dir="ltr"
              >
                {formattedOutput}
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* Optional escaped string result */}
      {escapeNote && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              النص المُهرّب (JSON String)
            </span>
            <CopyButton text={escapeNote} label="نسخ النص" variant="subtle" />
          </div>
          <pre
            className="code-scroll p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all"
            dir="ltr"
          >
            {escapeNote}
          </pre>
        </div>
      )}
    </div>
  );
}
