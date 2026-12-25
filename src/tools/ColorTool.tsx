import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): RGB | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

function rgbToHex({ r, g, b }: RGB): string {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToRgb({ h, s, l }: HSL): RGB {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(hn) * 255),
    b: Math.round(hue2rgb(hn - 1 / 3) * 255),
  };
}

function relativeLuminance({ r, g, b }: RGB): number {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(c1: RGB, c2: RGB): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

const SHADE_STEPS = [
  { step: 50, l: 96 },
  { step: 100, l: 90 },
  { step: 200, l: 82 },
  { step: 300, l: 72 },
  { step: 400, l: 60 },
  { step: 500, l: 50 },
  { step: 600, l: 41 },
  { step: 700, l: 32 },
  { step: 800, l: 24 },
  { step: 900, l: 16 },
];

export function ColorTool() {
  const [hex, setHex] = useState('#2563EB');
  const [bgHex, setBgHex] = useState('#FFFFFF');
  const [copiedShade, setCopiedShade] = useState<string | null>(null);

  const rgb = useMemo(() => hexToRgb(hex) ?? { r: 37, g: 99, b: 235 }, [hex]);
  const bgRgb = useMemo(() => hexToRgb(bgHex) ?? { r: 255, g: 255, b: 255 }, [bgHex]);
  const hsl = useMemo(() => rgbToHsl(rgb), [rgb]);

  const normalizedHex = rgbToHex(rgb);
  const rgbString = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  const hslString = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
  const ratio = useMemo(() => contrastRatio(rgb, bgRgb), [rgb, bgRgb]);

  const ramp = useMemo(() => {
    return SHADE_STEPS.map(({ step, l }) => {
      const shadeRgb = hslToRgb({ h: hsl.h, s: hsl.s, l });
      return { step, hex: rgbToHex(shadeRgb), l };
    });
  }, [hsl.h, hsl.s]);

  const handleShadeClick = async (shadeHex: string) => {
    try {
      await navigator.clipboard.writeText(shadeHex);
    } catch {
      // Ignore clipboard failure
    }
    setCopiedShade(shadeHex);
    window.setTimeout(() => setCopiedShade(null), 1200);
  };

  return (
    <div className="space-y-5">
      {/* Primary Converter Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center gap-4">
            <input
              type="color"
              value={normalizedHex}
              onChange={(e) => setHex(e.target.value.toUpperCase())}
              className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent shrink-0"
              aria-label="اختيار اللون الأساسي"
            />
            <div className="flex-1 space-y-1.5">
              <label htmlFor="fg-hex-input" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                قيمة HEX الأساسية
              </label>
              <input
                id="fg-hex-input"
                type="text"
                value={hex}
                onChange={(e) => setHex(e.target.value)}
                spellCheck={false}
                placeholder="#2563EB"
                className="w-full px-3 py-2 font-mono text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                dir="ltr"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {[
              ['HEX', normalizedHex],
              ['RGB', rgbString],
              ['HSL', hslString],
              ['CSS Var', `--color-brand: ${normalizedHex};`],
            ].map(([label, val]) => (
              <div key={label} className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">{label}</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                    {val}
                  </span>
                  <CopyButton text={val} label="نسخ" variant="subtle" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Contrast Checker */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                فحص تباين WCAG ضد لون الخلفية
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={rgbToHex(bgRgb)}
                  onChange={(e) => setBgHex(e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
                  aria-label="اختيار لون الخلفية"
                />
                <input
                  type="text"
                  value={bgHex}
                  onChange={(e) => setBgHex(e.target.value)}
                  className="w-24 px-2 py-1 font-mono text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100"
                  dir="ltr"
                  aria-label="قيمة HEX للخلفية"
                />
              </div>
            </div>

            <div
              className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-1.5"
              style={{ backgroundColor: rgbToHex(bgRgb), color: normalizedHex }}
            >
              <div className="text-xl font-bold">نموذج نص عريض للعناوين</div>
              <p className="text-sm leading-relaxed">
                هذا النص يوضّح مدى وضوح القراءة الفعلي بين لون الخط ولون الخلفية المختارين.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">نسبة التباين</div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white" dir="ltr">
                {ratio.toFixed(2)}:1
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              {[
                { label: 'AA نص عادي (4.5:1)', pass: ratio >= 4.5 },
                { label: 'AA نص كبير (3:1)', pass: ratio >= 3.0 },
                { label: 'AAA نص عادي (7:1)', pass: ratio >= 7.0 },
              ].map((check) => (
                <span
                  key={check.label}
                  className={`inline-flex items-center gap-1 font-medium ${
                    check.pass
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {check.pass ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{check.label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tonal Shade Ramp */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            تدرجات لونية متناسقة (اضغط على أي درجة لنسخها)
          </span>
          <span className="text-xs text-slate-500 font-mono">HSL {hsl.h}° / {hsl.s}%</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10">
          {ramp.map((swatch) => {
            const isDark = swatch.l < 52;
            const isCopied = copiedShade === swatch.hex;
            return (
              <button
                key={swatch.step}
                type="button"
                onClick={() => handleShadeClick(swatch.hex)}
                style={{ backgroundColor: swatch.hex }}
                className={`h-20 p-2 flex flex-col justify-between items-start transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold tabular-nums opacity-85">
                  {swatch.step}
                </span>
                <span className="font-mono text-[11px] font-medium" dir="ltr">
                  {isCopied ? 'تم النسخ' : swatch.hex}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
