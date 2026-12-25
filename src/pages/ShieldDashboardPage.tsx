import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { AdminAuthGate } from '../components/AdminAuthGate';
import { CopyButton } from '../components/CopyButton';
import type { ShieldAdminState } from '../hooks/useShieldAdmin';
import type { Decision } from '../types/shield';

type DashTab = 'events' | 'rules' | 'overrides';
type DecisionFilter = 'all' | Decision;

interface ShieldDashboardPageProps {
  shield: ShieldAdminState;
  onOpenUsers: () => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(d);
}

function decisionMeta(decision: Decision) {
  if (decision === 'block') {
    return {
      label: 'محظور',
      cls: 'text-red-700 dark:text-red-400',
      Icon: ShieldAlert,
    };
  }
  if (decision === 'review') {
    return {
      label: 'مراجعة',
      cls: 'text-amber-700 dark:text-amber-400',
      Icon: Clock,
    };
  }
  return {
    label: 'مسموح',
    cls: 'text-emerald-700 dark:text-emerald-400',
    Icon: ShieldCheck,
  };
}

export function ShieldDashboardPage({ shield, onOpenUsers }: ShieldDashboardPageProps) {
  const [tab, setTab] = useState<DashTab>('events');
  const [savingRules, setSavingRules] = useState(false);
  const [rulesNotice, setRulesNotice] = useState('');

  // Redirect URL & WALL_LINK settings state
  const [redirectDraft, setRedirectDraft] = useState(shield.settings.redirectUrl);
  const [wallLinkDraft, setWallLinkDraft] = useState(shield.settings.wallLink);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    setRedirectDraft(shield.settings.redirectUrl);
  }, [shield.settings.redirectUrl]);

  useEffect(() => {
    setWallLinkDraft(shield.settings.wallLink);
  }, [shield.settings.wallLink]);

  // Filters & selection
  const [filterDecision, setFilterDecision] = useState<DecisionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Manual override form
  const [ovIp, setOvIp] = useState('');
  const [ovAction, setOvAction] = useState<'block' | 'allow'>('block');
  const [ovNote, setOvNote] = useState('');
  const [ovError, setOvError] = useState('');

  const signupUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/register';
    return `${window.location.origin}/register`;
  }, []);

  const stats = useMemo(() => {
    let blocked = 0;
    let review = 0;
    let allowed = 0;
    for (const ev of shield.events) {
      if (ev.decision === 'block') blocked++;
      else if (ev.decision === 'review') review++;
      else allowed++;
    }
    return { total: shield.events.length, blocked, review, allowed };
  }, [shield.events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shield.events.filter((ev) => {
      if (filterDecision !== 'all' && ev.decision !== filterDecision) return false;
      if (!q) return true;
      return (
        ev.fullName.toLowerCase().includes(q) ||
        ev.email.toLowerCase().includes(q) ||
        ev.clientIp.toLowerCase().includes(q) ||
        ev.id.toLowerCase().includes(q)
      );
    });
  }, [shield.events, filterDecision, searchQuery]);

  const selectedEvent = useMemo(
    () => shield.events.find((e) => e.id === selectedEventId) ?? null,
    [shield.events, selectedEventId]
  );

  const handleSaveRules = async () => {
    if (!shield.rules) return;
    setSavingRules(true);
    setRulesNotice('');
    const res = await shield.saveRules(shield.rules);
    setSavingRules(false);
    if (res.ok) {
      setRulesNotice('تم حفظ القواعد وتفعيلها فوراً.');
      window.setTimeout(() => setRulesNotice(''), 2500);
    } else {
      setRulesNotice(res.error || 'تعذّر حفظ القواعد.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsNotice(null);
    const res = await shield.saveSettings({
      redirectUrl: redirectDraft.trim(),
      wallLink: wallLinkDraft.trim(),
    });
    setSavingSettings(false);
    if (res.ok) {
      setSettingsNotice({ kind: 'ok', text: 'تم حفظ الروابط وتفعيلها بنجاح.' });
      window.setTimeout(() => setSettingsNotice(null), 2600);
    } else {
      setSettingsNotice({ kind: 'err', text: res.error || 'تعذّر حفظ الإعدادات.' });
    }
  };

  const handleAddOverride = async (ip: string, action: 'block' | 'allow', note: string) => {
    setOvError('');
    const res = await shield.addOverride(ip, action, note);
    if (res.ok) {
      setOvIp('');
      setOvNote('');
    } else {
      setOvError(res.error || 'تعذّر إضافة العنوان.');
    }
  };

  const handleClearEvents = async () => {
    const ok = await shield.clearEvents();
    if (ok) {
      setSelectedEventId(null);
    }
  };

  if (!shield.adminToken) {
    return (
      <AdminAuthGate
        authLoading={shield.authLoading}
        needsSetup={shield.needsSetup}
        usesEnvPasscode={shield.usesEnvPasscode}
        authError={shield.authError}
        authSubmitting={shield.authSubmitting}
        onSubmit={shield.submitAdminAuth}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 dark:divide-slate-800">
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي المحاولات</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">محظور تلقائياً</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
            {stats.blocked}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">قيد المراجعة</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {stats.review}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            مسموح ({shield.registeredUsersCount} حساب مسجّل)
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.allowed}
          </div>
        </div>
      </div>

      {/* Tabs + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
          role="group"
          aria-label="أقسام لوحة المراقبة"
        >
          {(
            [
              ['events', 'السجل المباشر'],
              ['rules', 'قواعد الكشف والإعدادات'],
              ['overrides', 'قوائم السماح والحظر'],
            ] as [DashTab, string][]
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenUsers}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            إدارة المستخدمين
          </button>
          <a
            href="/register"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <span>رابط التسجيل</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={shield.logout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>خروج</span>
          </button>
        </div>
      </div>

      {shield.dataError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-300">
          {shield.dataError}
        </div>
      )}

      {/* TAB 1: Live Events */}
      {tab === 'events' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالاسم أو البريد أو IP..."
                  className="pr-8 pl-3 py-1.5 text-xs w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
                role="group"
                aria-label="تصفية حسب القرار"
              >
                {(
                  [
                    ['all', 'الكل'],
                    ['block', 'محظور'],
                    ['review', 'مراجعة'],
                    ['allow', 'مسموح'],
                  ] as [DecisionFilter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterDecision(id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filterDecision === id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {shield.events.length > 0 && (
              <button
                type="button"
                onClick={handleClearEvents}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>مسح السجل</span>
              </button>
            )}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            {filteredEvents.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {shield.events.length === 0
                    ? 'لا توجد محاولات تسجيل حتى الآن. شارك صفحة التسجيل المستقلة لتظهر البيانات هنا مباشرة.'
                    : 'لا توجد نتائج تطابق عوامل التصفية الحالية.'}
                </p>
                {shield.events.length === 0 && (
                  <a
                    href="/register"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                  >
                    <span>فتح صفحة التسجيل</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 text-right font-medium">القرار</th>
                      <th className="py-2.5 px-4 text-right font-medium">الدرجة</th>
                      <th className="py-2.5 px-4 text-right font-medium">المستخدم</th>
                      <th className="py-2.5 px-4 text-right font-medium">IP</th>
                      <th className="py-2.5 px-4 text-right font-medium">WSS / HTTP</th>
                      <th className="py-2.5 px-4 text-right font-medium">البروتوكول</th>
                      <th className="py-2.5 px-4 text-right font-medium">الوقت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredEvents.map((ev) => {
                      const meta = decisionMeta(ev.decision);
                      const isSelected = ev.id === selectedEventId;
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => setSelectedEventId(isSelected ? null : ev.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/80 dark:bg-blue-500/10'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 font-medium ${meta.cls}`}>
                              <meta.Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{meta.label}</span>
                            </span>
                            {ev.source === 'wall' && (
                              <span className="mr-1.5 text-[11px] text-sky-600 dark:text-sky-400">
                                · حائط {ev.wallId || 'العروض'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {ev.score}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{ev.fullName}</div>
                            <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                              {ev.email}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                            {ev.clientIp}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                            {ev.wssMedianMs ?? '—'} / {ev.httpMedianMs ?? '—'} ms
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                            {ev.protocol}
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                            {formatTime(ev.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Selected Event Signal Inspector */}
          {selectedEvent && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    تحليل الإشارات الكامل
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500" dir="ltr">
                    {selectedEvent.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                    {selectedEvent.clientIp}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleAddOverride(selectedEvent.clientIp, 'block', `حظر من الحدث ${selectedEvent.id}`)
                    }
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    حظر هذا IP
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAddOverride(selectedEvent.clientIp, 'allow', `سماح من الحدث ${selectedEvent.id}`)
                    }
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    السماح لهذا IP
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEventId(null)}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    aria-label="إغلاق التفاصيل"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {selectedEvent.signals.map((sig) => (
                  <div
                    key={sig.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {sig.label}
                        </span>
                        {sig.englishName && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                            {sig.englishName}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{sig.summary}</div>
                      <div className="font-mono text-[11px] text-slate-500 break-all" dir="ltr">
                        {sig.detail}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          sig.status === 'risk'
                            ? 'text-red-700 dark:text-red-400'
                            : sig.status === 'warn'
                              ? 'text-amber-700 dark:text-amber-400'
                              : sig.status === 'ok'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                        }`}
                        dir="ltr"
                      >
                        {sig.verdict}
                      </span>
                      <span className="font-mono tabular-nums font-semibold w-10 text-left text-slate-900 dark:text-slate-100" dir="ltr">
                        +{sig.scoreAdded}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Detection Rules & Redirect Settings */}
      {tab === 'rules' && shield.rules && (
        <div className="space-y-4">
          {/* Redirect URL & Standalone Signup Link Settings */}
          <form
            onSubmit={handleSaveSettings}
            className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  إعدادات رابط التسجيل والتحويل التلقائي
                </span>
              </div>
              <CopyButton text={signupUrl} label="نسخ رابط /register" />
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="redirect-url-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  رابط التحويل بعد نجاح التسجيل (Redirect URL)
                </label>
                <input
                  id="redirect-url-input"
                  type="text"
                  required
                  value={redirectDraft}
                  onChange={(e) => setRedirectDraft(e.target.value)}
                  dir="ltr"
                  placeholder="/earn أو https://earnlab.com"
                  className="w-full px-3.5 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-left"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wall-link-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  رابط الحائط الخارجي (WALL_LINK)
                </label>
                <input
                  id="wall-link-input"
                  type="url"
                  required
                  value={wallLinkDraft}
                  onChange={(e) => setWallLinkDraft(e.target.value)}
                  dir="ltr"
                  placeholder="https://example.com/offerwall?..."
                  className="w-full px-3.5 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-left"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  يمكن ضبطهما أيضاً عبر متغيري البيئة <span className="font-mono" dir="ltr">REDIRECT_URL</span> و{' '}
                  <span className="font-mono" dir="ltr">WALL_LINK</span>.
                </p>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {savingSettings ? 'جاري الحفظ...' : 'حفظ الروابط'}
                </button>
              </div>
            </div>

            {settingsNotice && (
              <div
                className={`text-xs font-medium flex items-center gap-1.5 ${
                  settingsNotice.kind === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{settingsNotice.text}</span>
              </div>
            )}
          </form>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  عتبات القرار والحظر التلقائي
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={shield.rules.autoBlockEnabled}
                  onChange={(e) =>
                    shield.rules &&
                    shield.setRules({ ...shield.rules, autoBlockEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                <span>تفعيل الحظر التلقائي الفوري</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">عتبة الحظر الفوري</span>
                  <span className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                    {shield.rules.blockThreshold} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={shield.rules.blockThreshold}
                  onChange={(e) =>
                    shield.rules &&
                    shield.setRules({ ...shield.rules, blockThreshold: Number(e.target.value) })
                  }
                  className="w-full accent-red-600 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">عتبة المراجعة اليدوية</span>
                  <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                    {shield.rules.reviewThreshold} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={Math.max(10, shield.rules.blockThreshold - 5)}
                  value={shield.rules.reviewThreshold}
                  onChange={(e) =>
                    shield.rules &&
                    shield.setRules({ ...shield.rules, reviewThreshold: Number(e.target.value) })
                  }
                  className="w-full accent-amber-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {shield.rules.signals.map((sig) => (
              <div
                key={sig.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1">
                  <label className="inline-flex flex-wrap items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={sig.enabled}
                      onChange={(e) =>
                        shield.rules &&
                        shield.setRules({
                          ...shield.rules,
                          signals: shield.rules.signals.map((s) =>
                            s.id === sig.id ? { ...s, enabled: e.target.checked } : s
                          ),
                        })
                      }
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {sig.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                      {sig.englishName}
                    </span>
                  </label>
                  <p className="text-xs text-slate-600 dark:text-slate-400 pr-6">
                    {sig.description}
                  </p>
                </div>

                <div className="flex items-center gap-3 md:w-52 shrink-0 pr-6 md:pr-0">
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={sig.weight}
                    disabled={!sig.enabled}
                    onChange={(e) =>
                      shield.rules &&
                      shield.setRules({
                        ...shield.rules,
                        signals: shield.rules.signals.map((s) =>
                          s.id === sig.id ? { ...s, weight: Number(e.target.value) } : s
                        ),
                      })
                    }
                    className="flex-1 accent-blue-600 disabled:opacity-40 cursor-pointer"
                  />
                  <span className="font-mono text-xs tabular-nums w-12 text-left text-slate-800 dark:text-slate-200">
                    {sig.weight} نقطة
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
              {rulesNotice && (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{rulesNotice}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleSaveRules}
              disabled={savingRules}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {savingRules ? 'جاري الحفظ...' : 'حفظ وتفعيل القواعد'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Manual IP Overrides */}
      {tab === 'overrides' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddOverride(ovIp, ovAction, ovNote);
            }}
            className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1 flex-1 min-w-[160px]">
              <label htmlFor="ov-ip" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                عنوان IP
              </label>
              <input
                id="ov-ip"
                type="text"
                required
                value={ovIp}
                onChange={(e) => setOvIp(e.target.value)}
                placeholder="203.0.113.10"
                dir="ltr"
                className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ov-action" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                الإجراء
              </label>
              <select
                id="ov-action"
                value={ovAction}
                onChange={(e) => setOvAction(e.target.value as 'block' | 'allow')}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="block">حظر دائم</option>
                <option value="allow">سماح دائم</option>
              </select>
            </div>

            <div className="space-y-1 flex-1 min-w-[160px]">
              <label htmlFor="ov-note" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                ملاحظة
              </label>
              <input
                id="ov-note"
                type="text"
                value={ovNote}
                onChange={(e) => setOvNote(e.target.value)}
                placeholder="سبب الإضافة..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>إضافة</span>
            </button>
          </form>

          {ovError && (
            <p className="text-xs text-red-700 dark:text-red-400">{ovError}</p>
          )}

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {shield.overrides.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد عناوين IP مضافة يدوياً حتى الآن.
              </div>
            ) : (
              shield.overrides.map((ov) => (
                <div
                  key={ov.ip}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                      {ov.ip}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        ov.action === 'block'
                          ? 'text-red-700 dark:text-red-400 font-medium'
                          : 'text-emerald-700 dark:text-emerald-400 font-medium'
                      }
                    >
                      {ov.action === 'block' ? 'محظور يدوياً' : 'مسموح يدوياً'}
                    </span>
                    {ov.note && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{ov.note}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => shield.deleteOverride(ov.ip)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>حذف</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
