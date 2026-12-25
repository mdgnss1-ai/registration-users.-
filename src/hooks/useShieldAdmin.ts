import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_REDIRECT_URL,
  type Decision,
  type IpOverride,
  type RegistrationEvent,
  type ShieldRulesConfig,
  type ShieldSettings,
} from '../types/shield';

export function useShieldAdmin(
  adminToken: string | null,
  onTokenChange: (token: string | null) => void
) {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [usesEnvPasscode, setUsesEnvPasscode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [events, setEvents] = useState<RegistrationEvent[]>([]);
  const [rules, setRules] = useState<ShieldRulesConfig | null>(null);
  const [overrides, setOverrides] = useState<IpOverride[]>([]);
  const [settings, setSettings] = useState<ShieldSettings>({
    redirectUrl: DEFAULT_REDIRECT_URL,
    wallLink: '',
  });
  const [registeredUsersCount, setRegisteredUsersCount] = useState(0);
  const [dataError, setDataError] = useState('');
  const [loadingData, setLoadingData] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const authHeaders = useCallback(
    (token: string) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    []
  );

  // Check admin configuration & session status
  useEffect(() => {
    let active = true;
    const headers: Record<string, string> = {};
    if (adminToken) headers.Authorization = `Bearer ${adminToken}`;

    fetch('/api/admin/status', { headers })
      .then((res) => res.json())
      .then(
        (data: {
          needsSetup: boolean;
          usesEnvPasscode: boolean;
          authenticated: boolean;
        }) => {
          if (!active) return;
          setNeedsSetup(data.needsSetup);
          setUsesEnvPasscode(data.usesEnvPasscode);
          if (adminToken && !data.authenticated) {
            onTokenChange(null);
          }
        }
      )
      .catch(() => {
        if (active) setAuthError('تعذّر الاتصال بالخادم للتحقق من الحالة.');
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, [adminToken, onTokenChange]);

  const fetchDashboardState = useCallback(
    async (token: string) => {
      setLoadingData(true);
      try {
        const res = await fetch('/api/dashboard/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onTokenChange(null);
          return;
        }
        if (!res.ok) {
          setDataError('تعذّر تحميل بيانات لوحة المراقبة.');
          return;
        }
        const data = (await res.json()) as {
          events: RegistrationEvent[];
          rules: ShieldRulesConfig;
          overrides: IpOverride[];
          settings?: ShieldSettings;
          registeredUsersCount: number;
        };
        setEvents(data.events);
        setRules(data.rules);
        setOverrides(data.overrides);
        if (data.settings) {
          setSettings({
            redirectUrl: data.settings.redirectUrl || DEFAULT_REDIRECT_URL,
            wallLink: data.settings.wallLink || '',
          });
        }
        setRegisteredUsersCount(data.registeredUsersCount);
        setDataError('');
      } catch {
        setDataError('انقطع الاتصال بالخادم أثناء جلب البيانات.');
      } finally {
        setLoadingData(false);
      }
    },
    [onTokenChange]
  );

  // Sync state & connect live authenticated WebSocket
  useEffect(() => {
    if (!adminToken) return;
    fetchDashboardState(adminToken);

    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/dashboard`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: adminToken }));
      };

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(String(e.data)) as { event: string; payload: unknown };
          if (msg.event === 'event:created') {
            const incoming = msg.payload as RegistrationEvent;
            setEvents((prev) => {
              if (prev.some((x) => x.id === incoming.id)) return prev;
              return [incoming, ...prev];
            });
            if (incoming.decision === 'allow') {
              setRegisteredUsersCount((c) => c + 1);
            }
          } else if (msg.event === 'event:updated') {
            const updated = msg.payload as RegistrationEvent;
            setEvents((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
          } else if (msg.event === 'event:deleted') {
            const deleted = msg.payload as { id: string };
            setEvents((prev) => prev.filter((x) => x.id !== deleted.id));
            setRegisteredUsersCount((c) => Math.max(0, c - 1));
          } else if (msg.event === 'rules:updated') {
            setRules(msg.payload as ShieldRulesConfig);
          } else if (msg.event === 'overrides:updated') {
            setOverrides(msg.payload as IpOverride[]);
          } else if (msg.event === 'settings:updated') {
            setSettings(msg.payload as ShieldSettings);
          } else if (msg.event === 'events:cleared') {
            setEvents([]);
            setRegisteredUsersCount(0);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = (ev) => {
        if (closed || ev.code === 4401) return;
        reconnectTimer = window.setTimeout(() => {
          connect();
          fetchDashboardState(adminToken);
        }, 2500);
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [adminToken, fetchDashboardState]);

  const submitAdminAuth = useCallback(
    async (password: string): Promise<boolean> => {
      setAuthError('');
      setAuthSubmitting(true);
      try {
        const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const data = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !data.token) {
          setAuthError(data.error || 'تعذّر تسجيل الدخول.');
          return false;
        }
        setNeedsSetup(false);
        onTokenChange(data.token);
        return true;
      } catch {
        setAuthError('تعذّر الاتصال بالخادم.');
        return false;
      } finally {
        setAuthSubmitting(false);
      }
    },
    [needsSetup, onTokenChange]
  );

  const saveRules = useCallback(
    async (nextRules: ShieldRulesConfig): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'يلزم تسجيل الدخول.' };
      try {
        const res = await fetch('/api/rules', {
          method: 'PATCH',
          headers: authHeaders(adminToken),
          body: JSON.stringify(nextRules),
        });
        if (!res.ok) {
          return { ok: false, error: 'تعذّر حفظ القواعد.' };
        }
        const updated = (await res.json()) as ShieldRulesConfig;
        setRules(updated);
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
      }
    },
    [adminToken, authHeaders]
  );

  const saveSettings = useCallback(
    async (patch: Partial<ShieldSettings>): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'يلزم تسجيل الدخول.' };
      try {
        const res = await fetch('/api/settings', {
          method: 'PATCH',
          headers: authHeaders(adminToken),
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as ShieldSettings & { error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'تعذّر حفظ الإعدادات.' };
        }
        setSettings({
          redirectUrl: data.redirectUrl || DEFAULT_REDIRECT_URL,
          wallLink: data.wallLink || '',
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
      }
    },
    [adminToken, authHeaders]
  );

  const addOverride = useCallback(
    async (
      ip: string,
      action: 'block' | 'allow',
      note: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'يلزم تسجيل الدخول.' };
      try {
        const res = await fetch('/api/overrides', {
          method: 'POST',
          headers: authHeaders(adminToken),
          body: JSON.stringify({ ip, action, note }),
        });
        const data = (await res.json()) as IpOverride[] | { error?: string };
        if (!res.ok) {
          return {
            ok: false,
            error: !Array.isArray(data) && data.error ? data.error : 'تعذّر إضافة العنوان.',
          };
        }
        setOverrides(data as IpOverride[]);
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
      }
    },
    [adminToken, authHeaders]
  );

  const deleteOverride = useCallback(
    async (ip: string): Promise<boolean> => {
      if (!adminToken) return false;
      const res = await fetch(`/api/overrides/${encodeURIComponent(ip)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setOverrides((await res.json()) as IpOverride[]);
        return true;
      }
      return false;
    },
    [adminToken]
  );

  const updateEventDecision = useCallback(
    async (
      id: string,
      decision: Decision
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'يلزم تسجيل الدخول.' };
      try {
        const res = await fetch(`/api/events/${encodeURIComponent(id)}/decision`, {
          method: 'PATCH',
          headers: authHeaders(adminToken),
          body: JSON.stringify({ decision }),
        });
        const data = (await res.json()) as RegistrationEvent & { error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'تعذّر تحديث حالة المستخدم.' };
        }
        setEvents((prev) => prev.map((ev) => (ev.id === id ? data : ev)));
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
      }
    },
    [adminToken, authHeaders]
  );

  const deleteEvent = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'يلزم تسجيل الدخول.' };
      try {
        const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          return { ok: false, error: data.error || 'تعذّر حذف السجل.' };
        }
        setEvents((prev) => prev.filter((ev) => ev.id !== id));
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم.' };
      }
    },
    [adminToken]
  );

  const clearEvents = useCallback(async (): Promise<boolean> => {
    if (!adminToken) return false;
    const res = await fetch('/api/events', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setEvents([]);
      setRegisteredUsersCount(0);
      return true;
    }
    return false;
  }, [adminToken]);

  const logout = useCallback(() => {
    onTokenChange(null);
  }, [onTokenChange]);

  const refresh = useCallback(() => {
    if (adminToken) fetchDashboardState(adminToken);
  }, [adminToken, fetchDashboardState]);

  return {
    adminToken,
    authLoading,
    needsSetup,
    usesEnvPasscode,
    authError,
    authSubmitting,
    loadingData,
    dataError,
    events,
    rules,
    setRules,
    overrides,
    settings,
    registeredUsersCount,
    submitAdminAuth,
    saveRules,
    saveSettings,
    addOverride,
    deleteOverride,
    updateEventDecision,
    deleteEvent,
    clearEvents,
    logout,
    refresh,
  };
}

export type ShieldAdminState = ReturnType<typeof useShieldAdmin>;
