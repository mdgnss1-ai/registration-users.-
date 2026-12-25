import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

type SecurityTab = 'hash' | 'uuid' | 'password';
type HashAlgo = 'SHA-256' | 'SHA-512' | 'SHA-384' | 'SHA-1';

async function digestText(text: string, algo: HashAlgo): Promise<{ hex: string; base64: string }> {
  const data = new TextEncoder().encode(text);
  const buffer = await crypto.subtle.digest(algo, data);
  const bytes = new Uint8Array(buffer);
  let hex = '';
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
    binary += String.fromCharCode(bytes[i]);
  }
  return { hex, base64: btoa(binary) };
}

function generateUuidList(count: number, uppercase: boolean, noHyphens: boolean): string[] {
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    let id: string;
    if (typeof crypto.randomUUID === 'function') {
      id = crypto.randomUUID();
    } else {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    if (noHyphens) id = id.replace(/-/g, '');
    if (uppercase) id = id.toUpperCase();
    list.push(id);
  }
  return list;
}

function generatePassword(
  length: number,
  useUpper: boolean,
  useLower: boolean,
  useDigits: boolean,
  useSymbols: boolean
): { value: string; entropyBits: number } {
  let charset = '';
  if (useUpper) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (useLower) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (useDigits) charset += '0123456789';
  if (useSymbols) charset += '!@#$%^&*()-_=+[]{};:,.?';
  if (!charset) return { value: '', entropyBits: 0 };

  const randomValues = new Uint32Array(length);
  crypto.getRandomValues(randomValues);
  let value = '';
  for (let i = 0; i < length; i++) {
    value += charset[randomValues[i] % charset.length];
  }
  const entropyBits = Math.round(length * Math.log2(charset.length));
  return { value, entropyBits };
}

export function SecurityTool() {
  const [tab, setTab] = useState<SecurityTab>('hash');

  // Hash state
  const [hashInput, setHashInput] = useState('ورشة المطور');
  const [hashResults, setHashResults] = useState<Record<HashAlgo, { hex: string; base64: string }>>({
    'SHA-256': { hex: '', base64: '' },
    'SHA-512': { hex: '', base64: '' },
    'SHA-384': { hex: '', base64: '' },
    'SHA-1': { hex: '', base64: '' },
  });
  const [hashFormat, setHashFormat] = useState<'hex' | 'base64'>('hex');

  useEffect(() => {
    let active = true;
    const algos: HashAlgo[] = ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'];
    Promise.all(algos.map((algo) => digestText(hashInput, algo).then((r) => [algo, r] as const))).then(
      (entries) => {
        if (!active) return;
        const next = {} as Record<HashAlgo, { hex: string; base64: string }>;
        for (const [algo, res] of entries) {
          next[algo] = res;
        }
        setHashResults(next);
      }
    );
    return () => {
      active = false;
    };
  }, [hashInput]);

  // UUID state
  const [uuidCount, setUuidCount] = useState(5);
  const [uuidUpper, setUuidUpper] = useState(false);
  const [uuidNoHyphens, setUuidNoHyphens] = useState(false);
  const [uuids, setUuids] = useState<string[]>(() => generateUuidList(5, false, false));

  const regenerateUuids = useCallback(
    (count = uuidCount, upper = uuidUpper, noHyphens = uuidNoHyphens) => {
      setUuids(generateUuidList(count, upper, noHyphens));
    },
    [uuidCount, uuidUpper, uuidNoHyphens]
  );

  // Password state
  const [pwLength, setPwLength] = useState(20);
  const [pwUpper, setPwUpper] = useState(true);
  const [pwLower, setPwLower] = useState(true);
  const [pwDigits, setPwDigits] = useState(true);
  const [pwSymbols, setPwSymbols] = useState(true);
  const [password, setPassword] = useState(() => generatePassword(20, true, true, true, true));

  const regeneratePassword = useCallback(
    (len = pwLength, u = pwUpper, l = pwLower, d = pwDigits, s = pwSymbols) => {
      setPassword(generatePassword(len, u, l, d, s));
    },
    [pwLength, pwUpper, pwLower, pwDigits, pwSymbols]
  );

  const strengthLabel =
    password.entropyBits >= 90
      ? { text: 'قوية جداً', cls: 'text-emerald-700 dark:text-emerald-400' }
      : password.entropyBits >= 65
        ? { text: 'قوية', cls: 'text-blue-700 dark:text-sky-400' }
        : password.entropyBits >= 45
          ? { text: 'متوسطة', cls: 'text-amber-700 dark:text-amber-400' }
          : { text: 'ضعيفة', cls: 'text-red-700 dark:text-red-400' };

  return (
    <div className="space-y-5">
      {/* Sub-tool segmented selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
          role="group"
          aria-label="أدوات التوليد والأمان"
        >
          {(
            [
              ['hash', 'مولّد الهاش (SHA)'],
              ['uuid', 'مولّد UUID v4'],
              ['password', 'كلمات المرور'],
            ] as [SecurityTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          تعتمد على واجهة Web Crypto المدمجة في المتصفح
        </span>
      </div>

      {/* Hash Generator */}
      {tab === 'hash' && (
        <div className="space-y-4">
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                النص المراد حساب بصمته
              </span>
              <div
                className="inline-flex items-center p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800"
                role="group"
                aria-label="تنسيق الناتج"
              >
                {(['hex', 'base64'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setHashFormat(fmt)}
                    className={`px-2 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      hashFormat === fmt
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {fmt === 'hex' ? 'Hex' : 'Base64'}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              placeholder="اكتب أو الصق النص هنا..."
              className="code-scroll w-full min-h-[120px] p-4 font-mono text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
              dir="auto"
            />
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {(['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'] as HashAlgo[]).map((algo) => {
              const value = hashResults[algo][hashFormat];
              return (
                <div key={algo} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-24 shrink-0">
                    <span className="text-xs font-semibold font-mono text-slate-800 dark:text-slate-200">
                      {algo}
                    </span>
                    {algo === 'SHA-1' && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                        قديم للأمان
                      </div>
                    )}
                  </div>
                  <div
                    className="flex-1 font-mono text-xs text-slate-700 dark:text-slate-300 break-all leading-relaxed"
                    dir="ltr"
                  >
                    {value || '—'}
                  </div>
                  <CopyButton text={value} label="نسخ" variant="subtle" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* UUID Generator */}
      {tab === 'uuid' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <span>العدد</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={uuidCount}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                    setUuidCount(n);
                    regenerateUuids(n, uuidUpper, uuidNoHyphens);
                  }}
                  className="w-16 px-2 py-1 font-mono text-xs tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={uuidUpper}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setUuidUpper(next);
                    regenerateUuids(uuidCount, next, uuidNoHyphens);
                  }}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                <span>أحرف كبيرة (UPPER)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={uuidNoHyphens}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setUuidNoHyphens(next);
                    regenerateUuids(uuidCount, uuidUpper, next);
                  }}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                <span>بدون شرطات</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => regenerateUuids()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>توليد جديد</span>
              </button>
              <CopyButton text={uuids.join('\n')} label="نسخ الكل" />
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {uuids.map((id, i) => (
              <div
                key={`${id}-${i}`}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <span className="font-mono text-[13px] text-slate-800 dark:text-slate-100 break-all" dir="ltr">
                  {id}
                </span>
                <CopyButton text={id} label="نسخ" variant="subtle" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Password Generator */}
      {tab === 'password' && (
        <div className="space-y-4">
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                className="font-mono text-lg sm:text-xl font-medium tracking-wide text-slate-900 dark:text-white break-all"
                dir="ltr"
              >
                {password.value || 'اختر نوعاً واحداً من الأحرف على الأقل'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => regeneratePassword()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>توليد</span>
                </button>
                <CopyButton text={password.value} label="نسخ" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                القوة:{' '}
                <strong className={strengthLabel.cls}>{strengthLabel.text}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{password.entropyBits} bit entropy</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{pwLength} حرف</span>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <label htmlFor="pw-length-range" className="font-medium">
                  طول كلمة المرور
                </label>
                <span className="font-mono tabular-nums font-semibold">{pwLength}</span>
              </div>
              <input
                id="pw-length-range"
                type="range"
                min={8}
                max={64}
                value={pwLength}
                onChange={(e) => {
                  const len = Number(e.target.value);
                  setPwLength(len);
                  regeneratePassword(len, pwUpper, pwLower, pwDigits, pwSymbols);
                }}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {
                  label: 'أحرف كبيرة (A–Z)',
                  checked: pwUpper,
                  onChange: (next: boolean) => {
                    setPwUpper(next);
                    regeneratePassword(pwLength, next, pwLower, pwDigits, pwSymbols);
                  },
                },
                {
                  label: 'أحرف صغيرة (a–z)',
                  checked: pwLower,
                  onChange: (next: boolean) => {
                    setPwLower(next);
                    regeneratePassword(pwLength, pwUpper, next, pwDigits, pwSymbols);
                  },
                },
                {
                  label: 'أرقام (0–9)',
                  checked: pwDigits,
                  onChange: (next: boolean) => {
                    setPwDigits(next);
                    regeneratePassword(pwLength, pwUpper, pwLower, next, pwSymbols);
                  },
                },
                {
                  label: 'رموز خاصة (!@#)',
                  checked: pwSymbols,
                  onChange: (next: boolean) => {
                    setPwSymbols(next);
                    regeneratePassword(pwLength, pwUpper, pwLower, pwDigits, next);
                  },
                },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.onChange(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
