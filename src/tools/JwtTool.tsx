import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import { CopyButton } from '../components/CopyButton';

const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfOTQyMSIsIm5hbWUiOiLYo9it2YXYryDYrdiz2YYiLCJyb2xlIjoiZGV2ZWxvcGVyIiwiaWF0IjoxNzE5MjI1NjAwLCJleHAiOjE5MDg4NDgwMDB9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

function decodeBase64UrlUtf8(input: string): string {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  if (pad === 2) base64 += '==';
  else if (pad === 3) base64 += '=';
  else if (pad === 1) throw new Error('طول جزء Base64URL غير صالح');

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function formatClaimTimestamp(epochSec: number): string {
  const date = new Date(epochSec * 1000);
  if (Number.isNaN(date.getTime())) return 'تاريخ غير صالح';
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(date);
}

export function JwtTool() {
  const [token, setToken] = useState(SAMPLE_JWT);

  const parsed = useMemo(():
    | { empty: true }
    | { empty: false; ok: false; error: string }
    | {
        empty: false;
        ok: true;
        headerJson: string;
        payloadJson: string;
        algorithm: string;
        tokenType: string;
        signature: string;
        exp: number | null;
        iat: number | null;
        nbf: number | null;
        isExpired: boolean | null;
        notYetValid: boolean | null;
      } => {
    const cleaned = token.trim().replace(/^Bearer\s+/i, '');
    if (!cleaned) {
      return { empty: true };
    }
    const parts = cleaned.split('.');
    if (parts.length !== 3) {
      return {
        empty: false,
        ok: false,
        error: 'رمز JWT يجب أن يتكون من 3 أجزاء مفصولة بنقطة (header.payload.signature).',
      };
    }

    try {
      const headerRaw = decodeBase64UrlUtf8(parts[0]);
      const payloadRaw = decodeBase64UrlUtf8(parts[1]);
      const header = JSON.parse(headerRaw) as Record<string, unknown>;
      const payload = JSON.parse(payloadRaw) as Record<string, unknown>;
      const signature = parts[2];

      const nowSec = Math.floor(Date.now() / 1000);
      const exp = typeof payload.exp === 'number' ? payload.exp : null;
      const iat = typeof payload.iat === 'number' ? payload.iat : null;
      const nbf = typeof payload.nbf === 'number' ? payload.nbf : null;

      return {
        empty: false,
        ok: true,
        headerJson: JSON.stringify(header, null, 2),
        payloadJson: JSON.stringify(payload, null, 2),
        algorithm: typeof header.alg === 'string' ? header.alg : 'غير محدد',
        tokenType: typeof header.typ === 'string' ? header.typ : 'JWT',
        signature,
        exp,
        iat,
        nbf,
        isExpired: exp !== null ? exp < nowSec : null,
        notYetValid: nbf !== null ? nbf > nowSec : null,
      };
    } catch (err) {
      return {
        empty: false,
        ok: false,
        error:
          err instanceof Error
            ? `تعذّر فك الرمز: ${err.message}`
            : 'تعذّر فك رمز JWT أو تحليل محتواه كـ JSON.',
      };
    }
  }, [token]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          يتم فك الرمز محلياً بالكامل داخل المتصفح دون إرسال أي بيانات أو التحقق من المفتاح السري.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setToken(SAMPLE_JWT)}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            مثال جاهز
          </button>
          <button
            type="button"
            onClick={() => setToken('')}
            disabled={!token}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Token Input */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            رمز JWT (يقبل بادئة Bearer تلقائياً)
          </span>
          <CopyButton text={token} label="نسخ الرمز" variant="subtle" />
        </div>
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          spellCheck={false}
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
          className="code-input code-scroll w-full min-h-[120px] p-4 text-[13px] leading-relaxed bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y break-all"
          aria-label="حقل رمز JWT"
        />
      </div>

      {/* Decoded Result */}
      {parsed.empty ? (
        <div className="border border-dashed border-slate-300 dark:border-slate-800 rounded-xl py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          الصق رمز JWT في الحقل أعلاه لعرض الرأس والبيانات وتفاصيل الصلاحية.
        </div>
      ) : !parsed.ok ? (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{parsed.error}</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary line */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              الخوارزمية:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {parsed.algorithm}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              النوع:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {parsed.tokenType}
              </strong>
            </span>
            {parsed.isExpired !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    parsed.isExpired
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {parsed.isExpired ? (
                    <>
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>منتهي الصلاحية</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>الصلاحية سارية</span>
                    </>
                  )}
                </span>
              </>
            )}
            {parsed.notYetValid && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>لم يبدأ سريانه بعد (nbf)</span>
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  الرأس (Header)
                </span>
                <CopyButton text={parsed.headerJson} label="نسخ" variant="subtle" />
              </div>
              <pre
                className="code-scroll p-4 font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 overflow-auto flex-1"
                dir="ltr"
              >
                {parsed.headerJson}
              </pre>
            </div>

            <div className="flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  البيانات (Payload)
                </span>
                <CopyButton text={parsed.payloadJson} label="نسخ" variant="subtle" />
              </div>
              <pre
                className="code-scroll p-4 font-mono text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 overflow-auto flex-1"
                dir="ltr"
              >
                {parsed.payloadJson}
              </pre>
            </div>
          </div>

          {/* Standard Time Claims */}
          {(parsed.iat !== null || parsed.exp !== null || parsed.nbf !== null) && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  التواريخ الزمنية القياسية
                </span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {parsed.iat !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <span className="text-slate-600 dark:text-slate-400">
                      تاريخ الإصدار (<code className="font-mono">iat</code>)
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-900 dark:text-slate-100">
                        {formatClaimTimestamp(parsed.iat)}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500" dir="ltr">
                        {parsed.iat}
                      </span>
                    </div>
                  </div>
                )}
                {parsed.nbf !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <span className="text-slate-600 dark:text-slate-400">
                      صالح اعتباراً من (<code className="font-mono">nbf</code>)
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-900 dark:text-slate-100">
                        {formatClaimTimestamp(parsed.nbf)}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500" dir="ltr">
                        {parsed.nbf}
                      </span>
                    </div>
                  </div>
                )}
                {parsed.exp !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <span className="text-slate-600 dark:text-slate-400">
                      تاريخ الانتهاء (<code className="font-mono">exp</code>)
                    </span>
                    <div className="flex items-center gap-3">
                      <span
                        className={
                          parsed.isExpired
                            ? 'text-red-700 dark:text-red-400 font-medium'
                            : 'text-slate-900 dark:text-slate-100'
                        }
                      >
                        {formatClaimTimestamp(parsed.exp)}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500" dir="ltr">
                        {parsed.exp}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Signature */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                التوقيع (Signature)
              </span>
              <CopyButton text={parsed.signature} label="نسخ" variant="subtle" />
            </div>
            <div
              className="p-4 font-mono text-xs text-slate-600 dark:text-slate-400 break-all"
              dir="ltr"
            >
              {parsed.signature}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
