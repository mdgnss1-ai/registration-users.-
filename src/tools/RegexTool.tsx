import { useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

interface MatchEntry {
  index: number;
  end: number;
  text: string;
  groups: string[];
}

const PRESETS = [
  {
    label: 'بريد إلكتروني',
    pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}',
    flags: 'g',
    sample: 'تواصل معنا عبر dev@example.com أو support@workshop.io لأي استفسار.',
  },
  {
    label: 'رابط URL',
    pattern: 'https?:\\/\\/[\\w.-]+(?:\\.[\\w.-]+)+(?:[\\w.,@?^=%&:/~+#-]*[\\w@?^=%&/~+#-])?',
    flags: 'gi',
    sample: 'الوثائق: https://developer.mozilla.org/en-US/docs والواجهة: http://localhost:3000/api',
  },
  {
    label: 'تاريخ YYYY-MM-DD',
    pattern: '(\\d{4})-(\\d{2})-(\\d{2})',
    flags: 'g',
    sample: 'تاريخ الإطلاق 2026-12-25 والموعد السابق كان 2025-04-10.',
  },
  {
    label: 'لون HEX',
    pattern: '#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\\b',
    flags: 'g',
    sample: 'Primary: #2563EB, Surface: #0F172A, Short: #fff, Invalid: #12345.',
  },
  {
    label: 'رقم هاتف مصري',
    pattern: '(?:\\+20|0)1[0125]\\d{8}\\b',
    flags: 'g',
    sample: 'الأرقام المتاحة: 01012345678 و +201298765432 و 01555556666.',
  },
];

export function RegexTool() {
  const [pattern, setPattern] = useState(PRESETS[2].pattern);
  const [flags, setFlags] = useState(PRESETS[2].flags);
  const [testText, setTestText] = useState(PRESETS[2].sample);
  const [replaceWith, setReplaceWith] = useState('$3/$2/$1');
  const [showReplace, setShowReplace] = useState(false);

  const toggleFlag = (flag: string) => {
    setFlags((prev) => (prev.includes(flag) ? prev.replace(flag, '') : prev + flag));
  };

  const result = useMemo(() => {
    if (!pattern) {
      return { valid: true as const, matches: [] as MatchEntry[], replaced: testText, error: '' };
    }
    try {
      const uniqueFlags = Array.from(new Set(flags.split(''))).join('');
      const execFlags = uniqueFlags.includes('g') ? uniqueFlags : `${uniqueFlags}g`;
      const regex = new RegExp(pattern, execFlags);
      const matches: MatchEntry[] = [];
      let safety = 0;

      while (safety < 500) {
        const m = regex.exec(testText);
        if (!m) break;
        safety++;
        matches.push({
          index: m.index,
          end: m.index + m[0].length,
          text: m[0],
          groups: m.slice(1).map((g) => g ?? ''),
        });
        if (m[0].length === 0) {
          regex.lastIndex++;
        }
      }

      const replaceRegex = new RegExp(pattern, uniqueFlags);
      const replaced = testText.replace(replaceRegex, replaceWith);

      return {
        valid: true as const,
        matches: uniqueFlags.includes('g') ? matches : matches.slice(0, 1),
        replaced,
        error: '',
      };
    } catch (err) {
      return {
        valid: false as const,
        matches: [] as MatchEntry[],
        replaced: '',
        error: err instanceof Error ? err.message : 'تعبير نمطي غير صالح',
      };
    }
  }, [pattern, flags, testText, replaceWith]);

  // Build highlighted segments safely via React nodes (no raw HTML injection)
  const highlightedSegments = useMemo(() => {
    if (!result.valid || result.matches.length === 0) {
      return [{ text: testText, isMatch: false, idx: -1 }];
    }
    const parts: { text: string; isMatch: boolean; idx: number }[] = [];
    let cursor = 0;
    result.matches.forEach((m, i) => {
      if (m.index > cursor) {
        parts.push({ text: testText.slice(cursor, m.index), isMatch: false, idx: -1 });
      }
      if (m.end > m.index) {
        parts.push({ text: testText.slice(m.index, m.end), isMatch: true, idx: i });
      }
      cursor = Math.max(cursor, m.end);
    });
    if (cursor < testText.length) {
      parts.push({ text: testText.slice(cursor), isMatch: false, idx: -1 });
    }
    return parts;
  }, [result, testText]);

  return (
    <div className="space-y-5">
      {/* Presets */}
      <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xs text-slate-500 dark:text-slate-400 ml-1">أنماط جاهزة:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setPattern(p.pattern);
              setFlags(p.flags);
              setTestText(p.sample);
            }}
            className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Pattern Input Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div
          className="flex-1 flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 px-3 focus-within:ring-2 focus-within:ring-blue-500/40"
          dir="ltr"
        >
          <span className="text-slate-400 font-mono text-sm select-none">/</span>
          <input
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            spellCheck={false}
            placeholder="أدخل التعبير النمطي..."
            className="flex-1 py-2.5 px-2 font-mono text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            aria-label="التعبير النمطي"
          />
          <span className="text-slate-400 font-mono text-sm select-none">/</span>
          <span className="pl-1 font-mono text-sm font-medium text-blue-600 dark:text-sky-400 select-none">
            {flags || ' '}
          </span>
        </div>

        <div
          className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 self-start sm:self-auto"
          role="group"
          aria-label="خيارات التعبير النمطي"
        >
          {[
            ['g', 'عالمي'],
            ['i', 'تجاهل الحالة'],
            ['m', 'متعدد الأسطر'],
            ['s', 'dotAll'],
          ].map(([flag, title]) => {
            const active = flags.includes(flag);
            return (
              <button
                key={flag}
                type="button"
                title={title}
                onClick={() => toggleFlag(flag)}
                className={`px-3 py-2 text-xs font-mono font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {flag}
              </button>
            );
          })}
        </div>
      </div>

      {!result.valid && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-mono" dir="ltr">
            {result.error}
          </span>
        </div>
      )}

      {/* Test Text & Live Highlight */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              النص الاختباري
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {testText.length} حرف
            </span>
          </div>
          <textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            spellCheck={false}
            placeholder="أدخل النص المراد اختباره..."
            className="code-scroll w-full flex-1 min-h-[180px] p-4 font-mono text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
            dir="auto"
          />
        </div>

        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              معاينة التطابقات
            </span>
            <span className="text-xs font-medium tabular-nums text-blue-700 dark:text-sky-400">
              {result.valid ? `${result.matches.length} تطابق` : 'خطأ'}
            </span>
          </div>
          <div
            className="code-scroll flex-1 min-h-[180px] p-4 font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words"
            dir="auto"
          >
            {highlightedSegments.map((seg, i) =>
              seg.isMatch ? (
                <mark
                  key={i}
                  className="bg-blue-200/80 dark:bg-blue-500/35 text-blue-950 dark:text-blue-100 rounded px-0.5"
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Replace Toggle & Section */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showReplace}
              onChange={(e) => setShowReplace(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
            />
            <span>اختبار الاستبدال (Replace)</span>
          </label>
          {showReplace && result.valid && (
            <CopyButton text={result.replaced} label="نسخ الناتج" variant="subtle" />
          )}
        </div>
        {showReplace && (
          <div className="p-4 space-y-3">
            <input
              type="text"
              value={replaceWith}
              onChange={(e) => setReplaceWith(e.target.value)}
              spellCheck={false}
              placeholder="مثال: $3/$2/$1"
              className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              dir="ltr"
              aria-label="نص الاستبدال"
            />
            <pre
              className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words"
              dir="auto"
            >
              {result.valid ? result.replaced : 'أصلح التعبير النمطي أولاً.'}
            </pre>
          </div>
        )}
      </div>

      {/* Matches Table */}
      {result.valid && result.matches.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              تفاصيل التطابقات والمجموعات
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 text-right font-medium w-12">#</th>
                  <th className="py-2.5 px-4 text-right font-medium">النص المطابق</th>
                  <th className="py-2.5 px-4 text-right font-medium w-28">الموضع</th>
                  <th className="py-2.5 px-4 text-right font-medium">المجموعات ($1, $2…)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {result.matches.map((m, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{i + 1}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                      {m.text || '(فارغ)'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500" dir="ltr">
                      {m.index}–{m.end}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                      {m.groups.length === 0
                        ? '—'
                        : m.groups.map((g, gi) => `$${gi + 1}: "${g}"`).join('  ·  ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
