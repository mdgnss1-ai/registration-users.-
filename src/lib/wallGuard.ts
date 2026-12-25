import { runVerifiedNetworkProbe } from './networkProbe';

export type WallGuardDecision =
  | { status: 'allow'; wallLink: string }
  | { status: 'block'; message: string }
  | { status: 'review'; message: string }
  | { status: 'unauthorized'; message: string }
  | { status: 'error'; message: string };

/**
 * Centralized guard settings — edit check interval here if needed.
 */
export const WALL_GUARD_CONFIG = {
  /** Background re-check interval while the user is on the portal (ms) */
  backgroundIntervalMs: 20_000,
  /** Primary active wall identifier sent to /api/wall/access */
  activeWallId: 'partner_wall',
  /** User-facing message when VPN / proxy / suspicion is detected */
  vpnBlockedMessage: 'أنت في VPN',
} as const;

export function isSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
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

/**
 * Runs a fresh silent network probe and asks the server decision engine
 * whether this visitor is allowed to open [WALL_LINK].
 *
 * mode:
 * - 'background': silent continuous check (no forced navigation, logs only when blocked/suspicious if server decides)
 * - 'click': mandatory immediate re-check before opening [WALL_LINK]
 */
export async function checkWallAccess(options: {
  mode: 'background' | 'click';
  wallId?: string;
  fullName?: string;
  email?: string;
}): Promise<WallGuardDecision> {
  const wallId = options.wallId || WALL_GUARD_CONFIG.activeWallId;

  try {
    const probe = await runVerifiedNetworkProbe(undefined, 'none').catch(() => null);
    if (!probe || !probe.challengeToken) {
      return {
        status: 'error',
        message: 'تعذّر إتمام الفحص الأمني للاتصال. يرجى إيقاف أدوات الحجب والمحاولة مجدداً.',
      };
    }

    const res = await fetch('/api/wall/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        wallId,
        mode: options.mode,
        challengeToken: probe.challengeToken,
        telemetry: probe.telemetry,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson
      ? ((await res.json().catch(() => ({}))) as {
          decision?: 'allow' | 'review' | 'block';
          message?: string;
          wallLink?: string;
        })
      : {};

    if (res.status === 401) {
      return {
        status: 'unauthorized',
        message: data.message || 'انتهت جلسة التسجيل. يرجى التسجيل مرة أخرى.',
      };
    }

    if (data.decision === 'block') {
      return {
        status: 'block',
        message: data.message || WALL_GUARD_CONFIG.vpnBlockedMessage,
      };
    }

    if (res.status === 403 && !isJson) {
      return {
        status: 'error',
        message: 'تعذّر الوصول للخادم بسبب طبقة حماية خارجية. يرجى تحديث الصفحة والمحاولة مرة أخرى.',
      };
    }

    if (res.status === 202 || data.decision === 'review') {
      return {
        status: 'review',
        message:
          data.message ||
          'تم رصد اشتباه في الاتصال — تم إيقاف فتح الحائط مؤقتاً للمراجعة الأمنية.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        message: data.message || 'تعذّر التحقق من الاتصال حالياً. يرجى المحاولة مرة أخرى.',
      };
    }

    if (options.mode === 'background') {
      return { status: 'allow', wallLink: '' };
    }

    const safeLink = isSafeHttpUrl(data.wallLink);
    if (!safeLink) {
      return {
        status: 'error',
        message: 'رابط الحائط غير مضبوط بشكل صالح في إعدادات النظام.',
      };
    }

    return { status: 'allow', wallLink: safeLink };
  } catch {
    return {
      status: 'error',
      message: 'تعذّر الاتصال بالخادم أثناء الفحص الأمني.',
    };
  }
}

/**
 * Attempts to close the current window/tab when VPN is detected.
 * Browsers block window.close() on tabs not opened via script, so callers
 * should always display a final locked "أنت في VPN" closed screen as fallback.
 */
export function attemptTerminateSession(): boolean {
  try {
    window.close();
    return window.closed;
  } catch {
    return false;
  }
}
