import { useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';

interface AdminAuthGateProps {
  authLoading: boolean;
  needsSetup: boolean;
  usesEnvPasscode: boolean;
  authError: string;
  authSubmitting: boolean;
  onSubmit: (password: string) => Promise<boolean>;
}

export function AdminAuthGate({
  authLoading,
  needsSetup,
  usesEnvPasscode,
  authError,
  authSubmitting,
  onSubmit,
}: AdminAuthGateProps) {
  const [password, setPassword] = useState('');

  if (authLoading) {
    return (
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
        جاري التحقق من حالة لوحة الإدارة...
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSubmit(password);
    if (ok) {
      setPassword('');
    }
  };

  return (
    <div className="max-w-md mx-auto mt-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
      <div className="flex items-start gap-3">
        <Lock className="w-6 h-6 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {needsSetup ? 'إعداد كلمة مرور المشرف (لأول مرة)' : 'تسجيل دخول لوحة الإدارة'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {needsSetup
              ? 'اختر كلمة مرور لحماية سجلات المستخدمين وقواعد الحظر. تُحفظ مشفّرة على الخادم ولا تُخزن كنص صريح.'
              : usesEnvPasscode
                ? 'أدخل قيمة ADMIN_PASSCODE المضبوطة في إعدادات البيئة.'
                : 'أدخل كلمة مرور المشرف للوصول إلى السجلات وإدارة المستخدمين وقواعد الحظر.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="admin-pass"
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            {needsSetup ? 'كلمة مرور جديدة (6 أحرف على الأقل)' : 'كلمة المرور'}
          </label>
          <input
            id="admin-pass"
            type="password"
            required
            minLength={needsSetup ? 6 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            dir="ltr"
            placeholder="••••••"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        {authError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{authError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={authSubmitting}
          className="w-full py-2.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {authSubmitting
            ? 'جاري التحقق...'
            : needsSetup
              ? 'حفظ كلمة المرور وفتح الإدارة'
              : 'دخول'}
        </button>
      </form>
    </div>
  );
}
