import { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeftRight, Trash2 } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

type EncodeMode = 'base64' | 'url' | 'html';
type Direction = 'encode' | 'decode';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function encodeHtmlEntities(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(text: string): string {
  const map: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': '\u00A0',
  };
  return text.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);|&#(\d+);|&#x([0-9a-fA-F]+);/g, (match, named, dec, hex) => {
    if (named) return map[match] ?? match;
    if (dec) return String.fromCodePoint(Number(dec));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return match;
  });
}

const MODE_SAMPLES: Record<EncodeMode, string> = {
  base64: 'مرحباً بك في ورشة المطور — UTF-8 ready!',
  url: 'https://example.com/search?q=أدوات المبرمجين&page=1',
  html: '<div class="card">Hello & "Welcome" — <strong>Arabic</strong></div>',
};

export function EncodeTool() {
  const [mode, setMode] = useState<EncodeMode>('base64');
  const [direction, setDirection] = useState<Direction>('encode');
  const [input, setInput] = useState(MODE_SAMPLES.base64);

  const result = useMemo(() => {
    if (!input) return { output: '', error: '' };
    try {
      if (mode === 'base64') {
        return {
          output: direction === 'encode' ? utf8ToBase64(input) : base64ToUtf8(input),
          error: '',
        };
      }
      if (mode === 'url') {
        return {
          output:
            direction === 'encode'
              ? encodeURIComponent(input)
              : decodeURIComponent(input),
          error: '',
        };
      }
      return {
        output:
          direction === 'encode'
            ? encodeHtmlEntities(input)
            : decodeHtmlEntities(input),
        error: '',
      };
    } catch (err) {
      return {
        output: '',
        error:
          err instanceof Error
            ? `تعذّر التحويل: ${err.message}`
            : 'المدخل غير صالح لعملية فك الترميز.',
      };
    }
  }, [input, mode, direction]);

  const handleModeChange = (next: EncodeMode) => {
    setMode(next);
    setDirection('encode');
    setInput(MODE_SAMPLES[next]);
  };

  const handleSwap = () => {
    if (result.error || !result.output) {
      setDirection((d) => (d === 'encode' ? 'decode' : 'encode'));
      return;
    }
    setInput(result.output);
    setDirection((d) => (d === 'encode' ? 'decode' : 'encode'));
  };

  const modeLabels: Record<EncodeMode, string> = {
    base64: 'Base64',
    url: 'URL Encoding',
    html: 'HTML Entities',
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
            role="group"
            aria-label="نوع الترميز"
          >
            {(['base64', 'url', 'html'] as EncodeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeChange(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                dir="ltr"
              >
                {modeLabels[m]}
              </button>
            ))}
          </div>

          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
            role="group"
            aria-label="اتجاه التحويل"
          >
            <button
              type="button"
              onClick={() => setDirection('encode')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                direction === 'encode'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              ترميز
            </button>
            <button
              type="button"
              onClick={() => setDirection('decode')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                direction === 'decode'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              فك الترميز
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>عكس المدخل والناتج</span>
          </button>
          <button
            type="button"
            onClick={() => setInput('')}
            disabled={!input}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {direction === 'encode' ? 'النص الأصلي' : `نص مُرمّز (${modeLabels[mode]})`}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {input.length} حرف
            </span>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            placeholder="أدخل النص هنا..."
            className="code-scroll w-full flex-1 min-h-[260px] p-4 font-mono text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
            dir="auto"
          />
        </div>

        <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {direction === 'encode' ? `الناتج (${modeLabels[mode]})` : 'النص بعد فك الترميز'}
            </span>
            <CopyButton text={result.output} label="نسخ" variant="subtle" disabled={!result.output} />
          </div>
          <div className="code-scroll flex-1 min-h-[260px] p-4 overflow-auto">
            {result.error ? (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="break-words">{result.error}</span>
              </div>
            ) : !result.output ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                سيظهر الناتج هنا فور الكتابة.
              </p>
            ) : (
              <pre
                className="font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-all"
                dir={direction === 'encode' ? 'ltr' : 'auto'}
              >
                {result.output}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
