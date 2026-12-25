import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Moon,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { runVerifiedNetworkProbe, type VerifiedProbeResult } from '../lib/networkProbe';

interface RegisterGatePageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

type SubmitOutcome =
  | { kind: 'idle' }
  | { kind: 'error'; message: string }
  | { kind: 'blocked'; message: string }
  | { kind: 'review'; message: string }
  | { kind: 'allowed'; message: string; redirectUrl: string };

function getSafeRedirectUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function RegisterGatePage({ theme, onToggleTheme }: RegisterGatePageProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome>({ kind: 'idle' });

  // Silent background network probe — never rendered or exposed to the user
  const probePromiseRef = useRef<Promise<VerifiedProbeResult | null> | null>(null);
  const probeStartedAtRef = useRef<number>(0);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    probeStartedAtRef.current = Date.now();
    probePromiseRef.current = runVerifiedNetworkProbe(undefined, 'none').catch(() => null);
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setOutcome({ kind: 'idle' });

    try {
      // Ensure silent background verification completes and is fresh (handles VPN toggled after load)
      let probe: VerifiedProbeResult | null = null;
      const probeAgeMs = Date.now() - probeStartedAtRef.current;
      if (probePromiseRef.current && probeAgeMs < 15000) {
        probe = await probePromiseRef.current;
      } else {
        probeStartedAtRef.current = Date.now();
        probe = await runVerifiedNetworkProbe(undefined, 'none').catch(() => null);
      }
      if (!probe || !probe.challengeToken) {
        probeStartedAtRef.current = Date.now();
        probe = await runVerifiedNetworkProbe(undefined, 'none').catch(() => null);
      }
      // Consume cached probe so a retry always acquires a fresh single-use server challenge
      probePromiseRef.current = null;
      probeStartedAtRef.current = 0;

      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          challengeToken: probe?.challengeToken ?? null,
          telemetry: probe?.telemetry ?? null,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as {
            decision?: 'allow' | 'review' | 'block';
            message?: string;
            error?: string;
            redirectUrl?: string;
          })
        : {};

      // Only show recorded security-block screen when our backend explicitly returned decision === 'block'
      if (data.decision === 'block') {
        setOutcome({
          kind: 'blocked',
          message:
            data.message ||
            'تعذّر إتمام التسجيل بسبب فحص الأمان. يرجى إيقاف أي VPN أو Proxy والمحاولة من اتصال مباشر.',
        });
        return;
      }

      if (res.status === 403 && !isJson) {
        setOutcome({
          kind: 'error',
          message:
            'تم رفض الطلب من طبقة الحماية الخارجية قبل وصوله إلى الخادم (لم يُسجّل في الداشبورد). تأكد من تحديث الصفحة أو إيقاف VPN والمحاولة مجدداً.',
        });
        return;
      }

      if (res.status === 202 || data.decision === 'review') {
        setOutcome({
          kind: 'review',
          message:
            data.message || 'تم استلام طلب التسجيل بنجاح وهو قيد المراجعة الأمنية حالياً.',
        });
        return;
      }

      if (!res.ok) {
        setOutcome({
          kind: 'error',
          message: data.error || 'تعذّر إتمام التسجيل. يرجى التحقق من البيانات والمحاولة مرة أخرى.',
        });
        return;
      }

      const safeUrl = getSafeRedirectUrl(data.redirectUrl);
      if (safeUrl) {
        setOutcome({
          kind: 'allowed',
          message: data.message || 'تم إنشاء حسابك بنجاح، جاري تحويلك الآن...',
          redirectUrl: safeUrl,
        });
        redirectTimerRef.current = window.setTimeout(() => {
          window.location.assign(safeUrl);
        }, 700);
      } else {
        setOutcome({
          kind: 'error',
          message: 'تم إنشاء الحساب بنجاح، لكن رابط التحويل غير مضبوط بشكل صحيح.',
        });
      }
    } catch {
      setOutcome({
        kind: 'error',
        message: 'تعذّر الاتصال بالخادم حالياً. يرجى المحاولة مرة أخرى بعد لحظات.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Subtle standalone corner utility (theme switch only — zero admin/dashboard controls) */}
      <div className="flex justify-end px-5 py-4">
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={theme === 'dark' ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>فاتح</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>داكن</span>
            </>
          )}
        </button>
      </div>

      {/* Centered Clean Registration Card */}
      <main className="flex-1 flex items-center justify-center px-4 pb-16 pt-2">
        <div className="w-full max-w-md border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              إنشاء حساب جديد
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              أدخل بياناتك لإتمام التسجيل والمتابعة إلى حسابك.
            </p>
          </div>

          {outcome.kind === 'blocked' && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-300 flex items-start gap-3"
            >
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="font-semibold">تم حظر محاولة التسجيل</div>
                <p className="text-xs leading-relaxed opacity-90">{outcome.message}</p>
              </div>
            </div>
          )}

          {outcome.kind === 'review' && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-300 flex items-start gap-3"
            >
              <Clock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="font-semibold">طلبك قيد المراجعة</div>
                <p className="text-xs leading-relaxed opacity-90">{outcome.message}</p>
              </div>
            </div>
          )}

          {outcome.kind === 'allowed' ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 p-5 text-emerald-900 dark:text-emerald-300 space-y-4"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold">تم التسجيل بنجاح</div>
                  <p className="text-xs leading-relaxed opacity-90">{outcome.message}</p>
                </div>
              </div>
              <a
                href={outcome.redirectUrl}
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
              >
                <span>الانتقال الآن</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  الاسم الكامل
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="أحمد محمد"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  البريد الإلكتروني
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-left"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  كلمة المرور
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete="new-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-left"
                />
              </div>

              {outcome.kind === 'error' && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-300"
                >
                  {outcome.message}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{submitting ? 'جاري التحقق والتسجيل...' : 'تسجيل الحساب'}</span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
