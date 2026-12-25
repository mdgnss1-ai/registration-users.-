import { useMemo, useState } from 'react';
import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

const SAMPLE_LEFT = `function calculateTotal(items) {
  let sum = 0;
  for (let i = 0; i < items.length; i++) {
    sum += items[i].price;
  }
  return sum;
}`;

const SAMPLE_RIGHT = `function calculateTotal(items, taxRate = 0.14) {
  const subtotal = items.reduce((acc, item) => acc + item.price * (item.qty ?? 1), 0);
  const tax = subtotal * taxRate;
  return Number((subtotal + tax).toFixed(2));
}`;

type DiffType = 'equal' | 'add' | 'remove';

interface DiffLine {
  type: DiffType;
  content: string;
  leftNo: number | null;
  rightNo: number | null;
}

function computeLineDiff(
  leftText: string,
  rightText: string,
  ignoreCase: boolean,
  ignoreWhitespace: boolean
): DiffLine[] {
  const a = leftText === '' ? [] : leftText.split('\n');
  const b = rightText === '' ? [] : rightText.split('\n');

  const normalize = (line: string) => {
    let s = line;
    if (ignoreWhitespace) s = s.trim().replace(/\s+/g, ' ');
    if (ignoreCase) s = s.toLowerCase();
    return s;
  };

  const na = a.map(normalize);
  const nb = b.map(normalize);
  const m = a.length;
  const n = b.length;

  // Classic LCS DP matrix (guarded for very large inputs)
  if (m * n > 250000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      if (i < m && i < n && na[i] === nb[i]) {
        out.push({ type: 'equal', content: a[i], leftNo: i + 1, rightNo: i + 1 });
      } else {
        if (i < m) out.push({ type: 'remove', content: a[i], leftNo: i + 1, rightNo: null });
        if (i < n) out.push({ type: 'add', content: b[i], leftNo: null, rightNo: i + 1 });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (na[i] === nb[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (na[i] === nb[j]) {
      result.push({ type: 'equal', content: a[i], leftNo: i + 1, rightNo: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', content: a[i], leftNo: i + 1, rightNo: null });
      i++;
    } else {
      result.push({ type: 'add', content: b[j], leftNo: null, rightNo: j + 1 });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: 'remove', content: a[i], leftNo: i + 1, rightNo: null });
    i++;
  }
  while (j < n) {
    result.push({ type: 'add', content: b[j], leftNo: null, rightNo: j + 1 });
    j++;
  }

  return result;
}

export function DiffTool() {
  const [left, setLeft] = useState(SAMPLE_LEFT);
  const [right, setRight] = useState(SAMPLE_RIGHT);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);

  const lines = useMemo(
    () => computeLineDiff(left, right, ignoreCase, ignoreWhitespace),
    [left, right, ignoreCase, ignoreWhitespace]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (const line of lines) {
      if (line.type === 'add') added++;
      else if (line.type === 'remove') removed++;
      else unchanged++;
    }
    return { added, removed, unchanged };
  }, [lines]);

  const unifiedText = useMemo(() => {
    return lines
      .map((l) => `${l.type === 'add' ? '+ ' : l.type === 'remove' ? '- ' : '  '}${l.content}`)
      .join('\n');
  }, [lines]);

  const handleSwap = () => {
    const tmp = left;
    setLeft(right);
    setRight(tmp);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => setIgnoreWhitespace(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <span>تجاهل المسافات الزائدة</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ignoreCase}
              onChange={(e) => setIgnoreCase(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <span>تجاهل حالة الأحرف</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تبديل</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLeft(SAMPLE_LEFT);
              setRight(SAMPLE_RIGHT);
            }}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            مثال جاهز
          </button>
          <button
            type="button"
            onClick={() => {
              setLeft('');
              setRight('');
            }}
            disabled={!left && !right}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Input Editors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">النص الأصلي</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {left ? left.split('\n').length : 0} سطر
            </span>
          </div>
          <textarea
            value={left}
            onChange={(e) => setLeft(e.target.value)}
            spellCheck={false}
            placeholder="الصق النسخة القديمة هنا..."
            className="code-input code-scroll w-full min-h-[220px] p-4 text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
            aria-label="النص الأصلي"
          />
        </div>

        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">النص المعدّل</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {right ? right.split('\n').length : 0} سطر
            </span>
          </div>
          <textarea
            value={right}
            onChange={(e) => setRight(e.target.value)}
            spellCheck={false}
            placeholder="الصق النسخة الجديدة هنا..."
            className="code-input code-scroll w-full min-h-[220px] p-4 text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
            aria-label="النص المعدل"
          />
        </div>
      </div>

      {/* Diff Output */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">نتيجة المقارنة</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
              +{stats.added} مضاف
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-red-700 dark:text-red-400 font-mono tabular-nums">
              -{stats.removed} محذوف
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stats.unchanged} متطابق</span>
          </div>
          <CopyButton text={unifiedText} label="نسخ الفروق" variant="subtle" disabled={lines.length === 0} />
        </div>

        <div className="code-scroll max-h-[420px] overflow-auto">
          {lines.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              أدخل نصين في الأعلى لعرض الفروق بينهما سطراً بسطر.
            </div>
          ) : stats.added === 0 && stats.removed === 0 ? (
            <div className="py-8 text-center text-sm text-emerald-700 dark:text-emerald-400 font-medium">
              النصان متطابقان تماماً حسب الخيارات الحالية.
            </div>
          ) : (
            <table className="w-full border-collapse font-mono text-[13px] leading-relaxed" dir="ltr">
              <tbody>
                {lines.map((line, idx) => {
                  const rowBg =
                    line.type === 'add'
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200'
                      : line.type === 'remove'
                        ? 'bg-red-50/90 dark:bg-red-950/35 text-red-950 dark:text-red-200'
                        : 'text-slate-700 dark:text-slate-300';
                  const symbol = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
                  const symbolColor =
                    line.type === 'add'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : line.type === 'remove'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-400';

                  return (
                    <tr key={idx} className={rowBg}>
                      <td className="w-10 px-2 py-0.5 text-right text-xs text-slate-400 select-none tabular-nums border-r border-slate-200/70 dark:border-slate-800/70">
                        {line.leftNo ?? ''}
                      </td>
                      <td className="w-10 px-2 py-0.5 text-right text-xs text-slate-400 select-none tabular-nums border-r border-slate-200/70 dark:border-slate-800/70">
                        {line.rightNo ?? ''}
                      </td>
                      <td className={`w-6 px-1.5 py-0.5 text-center font-semibold select-none ${symbolColor}`}>
                        {symbol}
                      </td>
                      <td className="px-2 py-0.5 whitespace-pre">{line.content || ' '}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
