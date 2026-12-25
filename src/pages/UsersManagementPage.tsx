import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  LogOut,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { AdminAuthGate } from '../components/AdminAuthGate';
import { CopyButton } from '../components/CopyButton';
import type { ShieldAdminState } from '../hooks/useShieldAdmin';
import type { Decision } from '../types/shield';

type StatusFilter = 'all' | Decision;

interface UsersManagementPageProps {
  shield: ShieldAdminState;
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

export function UsersManagementPage({ shield }: UsersManagementPageProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const signupUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/register';
    return `${window.location.origin}/register`;
  }, []);

  const stats = useMemo(() => {
    let allowed = 0;
    let review = 0;
    let blocked = 0;
    for (const ev of shield.events) {
      if (ev.decision === 'allow') allowed++;
      else if (ev.decision === 'review') review++;
      else blocked++;
    }
    return { total: shield.events.length, allowed, review, blocked };
  }, [shield.events]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shield.events.filter((ev) => {
      if (filter !== 'all' && ev.decision !== filter) return false;
      if (!q) return true;
      return (
        ev.fullName.toLowerCase().includes(q) ||
        ev.email.toLowerCase().includes(q) ||
        ev.clientIp.toLowerCase().includes(q) ||
        ev.id.toLowerCase().includes(q)
      );
    });
  }, [shield.events, filter, searchQuery]);

  const selectedUser = useMemo(
    () => shield.events.find((e) => e.id === selectedId) ?? null,
    [shield.events, selectedId]
  );

  const flashNotice = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 2600);
  };

  const handleSetDecision = async (id: string, next: Decision) => {
    setBusyId(id);
    const res = await shield.updateEventDecision(id, next);
    setBusyId(null);
    if (res.ok) {
      flashNotice('ok', 'تم تحديث حالة المستخدم بنجاح.');
    } else {
      flashNotice('err', res.error || 'تعذّر تحديث الحالة.');
    }
  };

  const handleDeleteUser = async (id: string) => {
    setBusyId(id);
    const res = await shield.deleteEvent(id);
    setBusyId(null);
    if (res.ok) {
      if (selectedId === id) setSelectedId(null);
      flashNotice('ok', 'تم حذف سجل المستخدم.');
    } else {
      flashNotice('err', res.error || 'تعذّر حذف السجل.');
    }
  };

  const handleIpOverride = async (ip: string, action: 'allow' | 'block', userId: string) => {
    const res = await shield.addOverride(ip, action, `من إدارة المستخدمين (${userId})`);
    if (res.ok) {
      flashNotice('ok', action === 'block' ? 'تم حظر عنوان IP.' : 'تم السماح لعنوان IP.');
    } else {
      flashNotice('err', res.error || 'تعذّر تحديث قائمة IP.');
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
          <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي المسجلين والمحاولات</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">مسموح</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.allowed}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">قيد المراجعة</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {stats.review}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">محظور</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
            {stats.blocked}
          </div>
        </div>
      </div>

      {/* External Standalone Signup URL Strip */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            رابط صفحة التسجيل الخارجية المستقلة
          </div>
          <div className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate" dir="ltr">
            {signupUrl}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CopyButton text={signupUrl} label="نسخ الرابط" />
          <a
            href="/register"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <span>فتح الصفحة</span>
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

      {notice && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
            notice.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 text-red-800 dark:text-red-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Search & Status Filters */}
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
              className="pr-8 pl-3 py-1.5 text-xs w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70"
            role="group"
            aria-label="تصفية حسب حالة المستخدم"
          >
            {(
              [
                ['all', 'الكل'],
                ['allow', 'مسموح'],
                ['review', 'مراجعة'],
                ['block', 'محظور'],
              ] as [StatusFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          عرض {filteredUsers.length} من {shield.events.length}
        </div>
      </div>

      {/* Users Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {shield.events.length === 0
                ? 'لا يوجد مستخدمون مسجلون بعد. شارك رابط صفحة التسجيل المستقلة لتبدأ الطلبات بالظهور هنا مباشرة.'
                : 'لا توجد نتائج تطابق عوامل البحث أو التصفية الحالية.'}
            </p>
            {shield.events.length === 0 && (
              <a
                href="/register"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                <span>تجربة صفحة التسجيل</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 text-right font-medium">المستخدم</th>
                  <th className="py-2.5 px-4 text-right font-medium">الحالة</th>
                  <th className="py-2.5 px-4 text-right font-medium">الدرجة</th>
                  <th className="py-2.5 px-4 text-right font-medium">ملخص القياسات</th>
                  <th className="py-2.5 px-4 text-right font-medium">IP</th>
                  <th className="py-2.5 px-4 text-right font-medium">التاريخ</th>
                  <th className="py-2.5 px-4 text-right font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredUsers.map((ev) => {
                  const meta = decisionMeta(ev.decision);
                  const isSelected = ev.id === selectedId;
                  const isBusy = busyId === ev.id;
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => setSelectedId(isSelected ? null : ev.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {ev.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                          {ev.email}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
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
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {ev.score}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                        WSS {ev.wssMedianMs ?? '—'} · HTTP {ev.httpMedianMs ?? '—'} ms · {ev.protocol}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                        {ev.clientIp}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {formatTime(ev.createdAt)}
                      </td>
                      <td
                        className="py-3 px-4 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`تغيير حالة ${ev.fullName}`}
                            value={ev.decision}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleSetDecision(ev.id, e.target.value as Decision)
                            }
                            className="px-2 py-1 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
                          >
                            <option value="allow">مسموح</option>
                            <option value="review">مراجعة</option>
                            <option value="block">محظور</option>
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteUser(ev.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                            aria-label={`حذف ${ev.fullName}`}
                            title="حذف المستخدم"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected User Full Measurement Breakdown */}
      {selectedUser && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                {selectedUser.fullName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500" dir="ltr">
                {selectedUser.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                {selectedUser.clientIp}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleIpOverride(selectedUser.clientIp, 'allow', selectedUser.id)
                }
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap shrink-0"
              >
                السماح لـ IP
              </button>
              <button
                type="button"
                onClick={() =>
                  handleIpOverride(selectedUser.clientIp, 'block', selectedUser.id)
                }
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap shrink-0"
              >
                حظر IP
              </button>
              <button
                type="button"
                onClick={() => handleDeleteUser(selectedUser.id)}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer whitespace-nowrap shrink-0"
              >
                حذف السجل
              </button>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="إغلاق التفاصيل"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white dark:bg-slate-900">
            <div>
              <div className="text-slate-500 dark:text-slate-400">WSS RTT / Jitter</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100" dir="ltr">
                {selectedUser.wssMedianMs ?? '—'} ms · {selectedUser.clientTelemetry.wssRttJitterMs ?? '—'} ms
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">HTTP RTT / TCP · TLS</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100" dir="ltr">
                {selectedUser.httpMedianMs ?? '—'} ms · {selectedUser.tcpHandshakeMs ?? '—'}/{selectedUser.tlsHandshakeMs ?? '—'} ms
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">WebRTC / IP العام</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100" dir="ltr">
                {selectedUser.clientTelemetry.webrtcPublicIps.length > 0
                  ? selectedUser.clientTelemetry.webrtcPublicIps.join(', ')
                  : `${selectedUser.clientTelemetry.webrtcHostCandidates} host · ${selectedUser.clientTelemetry.webrtcSrflxCandidates} srflx`}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">المنطقة الزمنية</div>
              <div className="font-mono font-medium text-slate-900 dark:text-slate-100" dir="ltr">
                {selectedUser.clientTelemetry.timezone || '—'}
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {selectedUser.signals.map((sig) => (
              <div
                key={sig.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {sig.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                      {sig.englishName}
                    </span>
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
                  <span
                    className="font-mono tabular-nums font-semibold w-10 text-left text-slate-900 dark:text-slate-100"
                    dir="ltr"
                  >
                    +{sig.scoreAdded}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
