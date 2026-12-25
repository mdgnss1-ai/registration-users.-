import { useEffect, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function getRelativeTimeArabic(targetMs: number, nowMs: number): string {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });

  if (abs < 60) return rtf.format(diffSec, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
  if (abs < 31536000) return rtf.format(Math.round(diffSec / 2592000), 'month');
  return rtf.format(Math.round(diffSec / 31536000), 'year');
}

export function TimestampTool() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);

  const [unixInput, setUnixInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [dateInput, setDateInput] = useState(() => toLocalDatetimeInputValue(new Date()));

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [paused]);

  const nowSec = Math.floor(nowMs / 1000);

  const parsedUnix = useMemo(():
    | null
    | { ok: false; error: string }
    | {
        ok: true;
        unit: string;
        ms: number;
        sec: number;
        iso: string;
        utc: string;
        localAr: string;
        localEn: string;
        relative: string;
      } => {
    const trimmed = unixInput.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return { ok: false, error: 'أدخل رقماً صحيحاً للـ Timestamp.' };
    // Auto-detect milliseconds vs seconds
    const isMs = Math.abs(num) >= 1e12;
    const ms = isMs ? num : num * 1000;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return { ok: false, error: 'القيمة خارج نطاق التاريخ الصالح.' };
    return {
      ok: true,
      unit: isMs ? 'مللي ثانية' : 'ثانية',
      ms,
      sec: Math.floor(ms / 1000),
      iso: date.toISOString(),
      utc: date.toUTCString(),
      localAr: new Intl.DateTimeFormat('ar-EG', {
        dateStyle: 'full',
        timeStyle: 'medium',
      }).format(date),
      localEn: new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(date),
      relative: getRelativeTimeArabic(ms, nowMs),
    };
  }, [unixInput, nowMs]);

  const parsedDate = useMemo(() => {
    if (!dateInput) return null;
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return {
      sec: Math.floor(d.getTime() / 1000),
      ms: d.getTime(),
      iso: d.toISOString(),
      utc: d.toUTCString(),
    };
  }, [dateInput]);

  const applyOffset = (deltaSeconds: number) => {
    const base = parsedUnix && parsedUnix.ok ? parsedUnix.sec : nowSec;
    const next = deltaSeconds === 0 ? nowSec : base + deltaSeconds;
    setUnixInput(String(next));
    setDateInput(toLocalDatetimeInputValue(new Date(next * 1000)));
  };

  return (
    <div className="space-y-5">
      {/* Live Current Unix Timestamp */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            الوقت الحالي (Unix Timestamp بالثواني)
          </div>
          <div className="flex items-baseline gap-3">
            <span
              className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-white"
              dir="ltr"
            >
              {nowSec}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500" dir="ltr">
              {nowMs} ms
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{paused ? 'استئناف' : 'إيقاف مؤقت'}</span>
          </button>
          <CopyButton text={String(nowSec)} label="نسخ الثواني" />
        </div>
      </div>

      {/* Converter Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Unix -> Date */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              من Unix Timestamp إلى تاريخ
            </span>
          </div>
          <div className="p-4 space-y-4 flex-1">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={unixInput}
                onChange={(e) => setUnixInput(e.target.value)}
                placeholder="1766666538"
                className="flex-1 px-3 py-2 font-mono text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                dir="ltr"
                aria-label="قيمة Unix Timestamp"
              />
              <button
                type="button"
                onClick={() => applyOffset(0)}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                الآن
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                ['-1 أسبوع', -604800],
                ['-1 يوم', -86400],
                ['+1 ساعة', 3600],
                ['+1 يوم', 86400],
                ['+1 أسبوع', 604800],
              ].map(([label, delta]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => applyOffset(delta as number)}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>

            {parsedUnix && !parsedUnix.ok && (
              <p className="text-xs text-red-700 dark:text-red-400">{parsedUnix.error}</p>
            )}

            {parsedUnix && parsedUnix.ok && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs pt-1">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">الوحدة المكتشفة</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{parsedUnix.unit}</span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">الزمن النسبي</span>
                  <span className="font-medium text-blue-700 dark:text-sky-400">{parsedUnix.relative}</span>
                </div>
                <div className="py-2.5 space-y-1">
                  <div className="text-slate-500 dark:text-slate-400">التوقيت المحلي (عربي)</div>
                  <div className="text-slate-900 dark:text-slate-100 font-medium">{parsedUnix.localAr}</div>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">ISO 8601</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                      {parsedUnix.iso}
                    </span>
                    <CopyButton text={parsedUnix.iso} label="نسخ" variant="subtle" />
                  </div>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">UTC</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                      {parsedUnix.utc}
                    </span>
                    <CopyButton text={parsedUnix.utc} label="نسخ" variant="subtle" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Date -> Unix */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              من تاريخ ووقت إلى Unix Timestamp
            </span>
          </div>
          <div className="p-4 space-y-4 flex-1">
            <input
              type="datetime-local"
              step="1"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              dir="ltr"
              aria-label="اختيار التاريخ والوقت"
            />

            {parsedDate && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">بالثواني (Seconds)</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white" dir="ltr">
                      {parsedDate.sec}
                    </span>
                    <CopyButton text={String(parsedDate.sec)} label="نسخ" variant="subtle" />
                  </div>
                </div>
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">بالمللي ثانية (ms)</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">
                      {parsedDate.ms}
                    </span>
                    <CopyButton text={String(parsedDate.ms)} label="نسخ" variant="subtle" />
                  </div>
                </div>
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">ISO 8601</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                      {parsedDate.iso}
                    </span>
                    <CopyButton text={parsedDate.iso} label="نسخ" variant="subtle" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
