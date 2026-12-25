import type {
  ClientProbeTelemetry,
  Decision,
  ServerNetworkObservation,
  ShieldRulesConfig,
  SignalId,
  SignalResult,
} from '../types/shield.ts';

/**
 * Thresholds for the latency, handshake, and rate rules.
 * Edit these constants here (or tune weights/thresholds in the Dashboard).
 */
export const DECISION_THRESHOLDS = {
  /** WSS / HTTP ratio above which WebSocket overhead looks proxy-like */
  wssToHttpRiskRatio: 1.45,
  wssToHttpWarnRatio: 1.15,
  /** HTTP / WSS ratio warning only for extreme asymmetry (normal HTTP fetch is ~1.32x slower) */
  httpToWssWarnRatio: 2.2,
  /** WSS jitter (ms) */
  wssJitterRiskMs: 45,
  wssJitterWarnMs: 25,
  /** WSS / TCP handshake ratio */
  wssToTcpRiskRatio: 3.0,
  /** Minimum TCP handshake (ms) required before computing ratio-based checks */
  minTcpForRatioMs: 10,
  /** TLS / TCP handshake ratio (TCP/h2 only) */
  tlsToTcpRiskRatio: 2.6,
  tlsToTcpWarnRatio: 2.1,
  /** Absolute TLS / QUIC handshake thresholds (ms) */
  tlsRiskAbsoluteMs: 280,
  tlsWarnAbsoluteMs: 180,
  /** X-Forwarded-For hop counts (Cloud Run / CDN edges normally add 2 hops) */
  forwardedHopsRisk: 4,
  forwardedHopsWarn: 3,
  /** Registration velocity per IP within 5 minutes */
  velocityRiskCount: 6,
  velocityWarnCount: 4,
} as const;

export interface DecisionEvaluation {
  score: number;
  decision: Decision;
  signals: SignalResult[];
  triggeredReasons: string[];
}

/**
 * Strictly validates that a redirect URL uses http: or https: (blocks javascript:, data:, etc.).
 */
export function validateRedirectUrl(rawUrl: string, fallback = '/earn'): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate) return fallback;
  // Allow safe internal relative paths like /earn (block protocol-relative // and backslashes)
  if (candidate.startsWith('/') && !candidate.startsWith('//') && !candidate.includes('\\')) {
    return candidate;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

/**
 * Strictly validates an external offer wall link (allows only https: / http:).
 */
export function validateWallLink(rawUrl: string, fallback: string): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

/**
 * Single authoritative service evaluating all proxy/VPN/bot signals
 * and returning the final allow / review / block decision.
 */
export function evaluateRegistrationDecision(
  telemetry: ClientProbeTelemetry,
  obs: ServerNetworkObservation,
  rules: ShieldRulesConfig
): DecisionEvaluation {
  const ruleMap = new Map<SignalId, (typeof rules.signals)[number]>();
  for (const r of rules.signals) ruleMap.set(r.id, r);

  const signals: SignalResult[] = [];
  const hardBlockReasons: string[] = [];
  let totalScore = 0;

  const pushSignal = (
    id: SignalId,
    verdict: string,
    status: SignalResult['status'],
    ratio: number,
    summary: string,
    detail: string
  ) => {
    const rule = ruleMap.get(id);
    if (!rule) return;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const scoreAdded = rule.enabled ? Math.round(rule.weight * clampedRatio) : 0;
    totalScore += scoreAdded;
    signals.push({
      id,
      label: rule.label,
      englishName: rule.englishName,
      verdict,
      category: rule.category,
      status,
      scoreAdded,
      maxWeight: rule.enabled ? rule.weight : 0,
      summary,
      detail,
    });
  };

  // 1. WSS vs TCP Latency Test (ratio-based to prevent false positives on normal HTTP overhead)
  if (!telemetry.wssConnected || telemetry.wssRttMedianMs === null) {
    pushSignal(
      'wss_tcp_delta',
      'Blocked',
      'warn',
      0.45,
      'تعذّر إتمام فحص WebSocket',
      telemetry.wssError || 'بعض البروكسيات تمنع ترقية الاتصال إلى WS/WSS أو تعيد قطعه.'
    );
  } else if (telemetry.httpRttMedianMs === null) {
    pushSignal(
      'wss_tcp_delta',
      'Unavailable',
      'unavailable',
      0,
      `WSS RTT: ${telemetry.wssRttMedianMs} ms`,
      telemetry.httpError || 'لم تتوفر عينات HTTP كافية للمقارنة.'
    );
  } else {
    const wss = Math.max(telemetry.wssRttMedianMs, 1);
    const httpMs = Math.max(telemetry.httpRttMedianMs, 1);
    const wssToHttp = wss / httpMs;
    const httpToWss = httpMs / wss;
    const jitter = telemetry.wssRttJitterMs ?? 0;
    const protoLower = telemetry.nextHopProtocol.toLowerCase();
    const isQuic = protoLower === 'h3' || telemetry.http3Supported === true;
    const tcpGap =
      !isQuic &&
      telemetry.tcpHandshakeMs !== null &&
      telemetry.tcpHandshakeMs >= DECISION_THRESHOLDS.minTcpForRatioMs
        ? wss / telemetry.tcpHandshakeMs
        : null;

    if (
      wssToHttp >= DECISION_THRESHOLDS.wssToHttpRiskRatio ||
      jitter >= DECISION_THRESHOLDS.wssJitterRiskMs ||
      (tcpGap !== null && tcpGap >= DECISION_THRESHOLDS.wssToTcpRiskRatio)
    ) {
      pushSignal(
        'wss_tcp_delta',
        'Proxy-like',
        'risk',
        1,
        `سلوك شبيه بالبروكسي (WSS=${wss}ms مقابل HTTP=${httpMs}ms)`,
        `النسبة WSS/HTTP=${wssToHttp.toFixed(2)}× · Jitter=${jitter}ms${
          tcpGap !== null ? ` · WSS/TCP=${tcpGap.toFixed(2)}×` : ''
        }`
      );
    } else if (
      wssToHttp >= DECISION_THRESHOLDS.wssToHttpWarnRatio ||
      httpToWss >= DECISION_THRESHOLDS.httpToWssWarnRatio ||
      jitter >= DECISION_THRESHOLDS.wssJitterWarnMs
    ) {
      pushSignal(
        'wss_tcp_delta',
        'Elevated',
        'warn',
        0.5,
        `تفاوت ملحوظ في زمن الاستجابة (Jitter=${jitter}ms)`,
        `WSS=${wss}ms · HTTP=${httpMs}ms · النسبة=${wssToHttp.toFixed(2)}×`
      );
    } else {
      pushSignal(
        'wss_tcp_delta',
        'Normal',
        'ok',
        0,
        `متسق ومستقر (Jitter=${jitter}ms)`,
        `WSS=${wss}ms · HTTP=${httpMs}ms · النسبة HTTP/WSS=${httpToWss.toFixed(2)}×`
      );
    }
  }

  // 2. TLS vs TCP RTT Test (QUIC/h3 merges TCP+TLS, so evaluate absolute handshake time instead of ratio)
  const protoForTls = telemetry.nextHopProtocol.toLowerCase();
  const isQuicForTls = protoForTls === 'h3' || telemetry.http3Supported === true;
  if (isQuicForTls && telemetry.tlsHandshakeMs !== null) {
    if (telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsRiskAbsoluteMs) {
      pushSignal(
        'tls_tcp_ratio',
        'Suspicious',
        'risk',
        0.9,
        `زمن مصافحة QUIC/TLS مرتفع (${telemetry.tlsHandshakeMs} ms)`,
        `Protocol=${telemetry.nextHopProtocol} · Handshake=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    } else if (telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsWarnAbsoluteMs) {
      pushSignal(
        'tls_tcp_ratio',
        'Elevated',
        'warn',
        0.4,
        `زمن مصافحة QUIC/TLS أطول من المعتاد (${telemetry.tlsHandshakeMs} ms)`,
        `Protocol=${telemetry.nextHopProtocol} · Handshake=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    } else {
      pushSignal(
        'tls_tcp_ratio',
        'Passed',
        'ok',
        0,
        `سليم — مصافحة HTTP/3 (QUIC) مدمجة (${telemetry.tlsHandshakeMs} ms)`,
        `Protocol=${telemetry.nextHopProtocol} · Handshake=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    }
  } else if (
    telemetry.tcpHandshakeMs !== null &&
    telemetry.tlsHandshakeMs !== null &&
    telemetry.tcpHandshakeMs >= DECISION_THRESHOLDS.minTcpForRatioMs
  ) {
    const ratio = telemetry.tlsHandshakeMs / telemetry.tcpHandshakeMs;
    if (
      ratio >= DECISION_THRESHOLDS.tlsToTcpRiskRatio ||
      telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsRiskAbsoluteMs
    ) {
      pushSignal(
        'tls_tcp_ratio',
        'Suspicious',
        'risk',
        1,
        `نسبة TLS/TCP مرتفعة (${ratio.toFixed(2)}×)`,
        `TCP=${telemetry.tcpHandshakeMs}ms · TLS=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    } else if (
      ratio >= DECISION_THRESHOLDS.tlsToTcpWarnRatio ||
      telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsWarnAbsoluteMs
    ) {
      pushSignal(
        'tls_tcp_ratio',
        'Elevated',
        'warn',
        0.45,
        `مصافحة TLS أطول من المعتاد (${ratio.toFixed(2)}×)`,
        `TCP=${telemetry.tcpHandshakeMs}ms · TLS=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    } else {
      pushSignal(
        'tls_tcp_ratio',
        'Passed',
        'ok',
        0,
        `سليم (${ratio.toFixed(2)}×)`,
        `TCP=${telemetry.tcpHandshakeMs}ms · TLS=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
      );
    }
  } else if (telemetry.tlsHandshakeMs !== null) {
    pushSignal(
      'tls_tcp_ratio',
      telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsRiskAbsoluteMs ? 'Elevated' : 'Passed',
      telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsRiskAbsoluteMs ? 'warn' : 'ok',
      telemetry.tlsHandshakeMs >= DECISION_THRESHOLDS.tlsRiskAbsoluteMs ? 0.35 : 0,
      `تم قياس TLS بدون TCP منفصل (${telemetry.tlsHandshakeMs} ms)`,
      `TCP=${telemetry.tcpHandshakeMs ?? '—'}ms · TLS=${telemetry.tlsHandshakeMs}ms (${telemetry.handshakeSource})`
    );
  } else {
    pushSignal(
      'tls_tcp_ratio',
      'Keep-Alive',
      'unavailable',
      0,
      'تم إعادة استخدام الاتصال المفتوح',
      'لم يتوفر توقيت مصافحة جديدة من Resource أو Navigation Timing.'
    );
  }

  // 3. HTTP/3 (QUIC) Connectivity Test
  const proto = telemetry.nextHopProtocol.toLowerCase();
  if (proto === 'h3' || telemetry.http3Supported === true) {
    pushSignal(
      'http3_quic',
      'Available',
      'ok',
      0,
      'HTTP/3 (QUIC) متاح وفعّال',
      `البروتوكول المفاوض عليه: ${telemetry.nextHopProtocol}`
    );
  } else if (proto === 'http/1.1' || proto === 'http/1.0') {
    pushSignal(
      'http3_quic',
      'Downgraded',
      'risk',
      0.8,
      `انخفاض إلى ${telemetry.nextHopProtocol}`,
      'قد يشير لبروكسي وسيط يفرض HTTP/1.1 أو يعطل HTTP/2 وQUIC.'
    );
  } else if (proto === 'h2') {
    pushSignal(
      'http3_quic',
      'TCP-only (h2)',
      'ok',
      0,
      'اتصال HTTP/2 طبيعي (QUIC غير مفعّل على المسار)',
      'h2 شائع على الشبكات السحابية؛ لا يُعد دليلاً منفرداً على البروكسي.'
    );
  } else {
    pushSignal(
      'http3_quic',
      'Unavailable',
      'unavailable',
      0,
      `البروتوكول: ${telemetry.nextHopProtocol}`,
      'فحص HTTP/3 يتطلب وصول مباشر عبر HTTPS/UDP 443.'
    );
  }

  // 4. TCP/IP Fingerprint Test
  const fp = obs.upstreamFingerprint;
  if (fp.p0fOs || fp.tcpTtl || fp.ja4 || fp.ja3) {
    const mismatch =
      (fp.p0fOs?.toLowerCase().includes('mismatch') ?? false) ||
      (fp.tcpTtl?.toLowerCase().includes('multi-hop') ?? false);
    const tunnel = fp.p0fOs?.toLowerCase().includes('wireguard') ?? false;

    if (mismatch) {
      pushSignal(
        'tcp_fingerprint',
        'Mismatch',
        'risk',
        1,
        'تعارض في بصمة TCP/IP مع هوية المتصفح',
        [fp.p0fOs, fp.tcpTtl ? `TTL: ${fp.tcpTtl}` : '', fp.ja4 ? `JA4: ${fp.ja4}` : '']
          .filter(Boolean)
          .join(' · ')
      );
    } else if (tunnel) {
      pushSignal(
        'tcp_fingerprint',
        'Suspicious',
        'warn',
        0.65,
        'مؤشر نفق VPN في البصمة',
        [fp.p0fOs, fp.tcpTtl ? `TTL: ${fp.tcpTtl}` : ''].filter(Boolean).join(' · ')
      );
    } else {
      pushSignal(
        'tcp_fingerprint',
        'Match',
        'ok',
        0,
        'بصمة TCP/IP متسقة',
        [fp.p0fOs, fp.tcpTtl ? `TTL: ${fp.tcpTtl}` : '', fp.ja4 ? `JA4: ${fp.ja4}` : '']
          .filter(Boolean)
          .join(' · ')
      );
    }
  } else {
    pushSignal(
      'tcp_fingerprint',
      'Needs Upstream',
      'unavailable',
      0,
      'لا توجد ترويسات p0f/JA4 أمام الخادم',
      `منفذ المقبس: ${obs.remotePort ?? '—'} · مرّر X-P0F-OS وX-TCP-TTL وX-JA4 من Nginx/eBPF.`
    );
  }

  // 5. WebRTC IP Leak Test (confirmed public IP leak is a smoking-gun hard block)
  if (!telemetry.webrtcAvailable) {
    pushSignal(
      'webrtc_check',
      'Blocked',
      'warn',
      0.55,
      'WebRTC محجوب أو معطّل',
      telemetry.webrtcError || 'غالباً بسبب إضافة خصوصية أو نفق VPN يمنع ICE.'
    );
  } else {
    const leakedIps = telemetry.webrtcPublicIps.filter((ip) => ip !== obs.clientIp);
    const httpIpSwitched =
      Boolean(telemetry.observedHttpIp) && telemetry.observedHttpIp !== obs.clientIp;
    if (leakedIps.length > 0) {
      hardBlockReasons.push('WebRTC IP Leak');
      pushSignal(
        'webrtc_check',
        'Leak',
        'risk',
        1,
        `تسرّب عنوان حقيقي مختلف عبر WebRTC (${leakedIps[0]})`,
        `HTTP IP=${obs.clientIp} · WebRTC Public=${telemetry.webrtcPublicIps.join(', ')}${
          httpIpSwitched ? ` · Initial HTTP=${telemetry.observedHttpIp}` : ''
        }`
      );
    } else if (httpIpSwitched) {
      pushSignal(
        'webrtc_check',
        'IP Drift',
        'risk',
        0.9,
        `تغيّر عنوان IP بين الفحص وإرسال الطلب`,
        `Initial HTTP=${telemetry.observedHttpIp} · Submit IP=${obs.clientIp}`
      );
    } else if (telemetry.webrtcRelayCandidates > 0 && telemetry.webrtcSrflxCandidates === 0) {
      pushSignal(
        'webrtc_check',
        'Relay-only',
        'warn',
        0.65,
        'اعتماد كامل على خادم Relay/TURN',
        `Host=${telemetry.webrtcHostCandidates} · srflx=0 · relay=${telemetry.webrtcRelayCandidates}`
      );
    } else if (telemetry.webrtcSrflxCandidates > 0) {
      pushSignal(
        'webrtc_check',
        'No Leak',
        'ok',
        0,
        'لا يوجد تسرّب — العنوان مطابق',
        `Host=${telemetry.webrtcHostCandidates} · srflx=${telemetry.webrtcSrflxCandidates} · IPs=${telemetry.webrtcPublicIps.join(', ') || 'none'}`
      );
    } else {
      pushSignal(
        'webrtc_check',
        'Local Only',
        'unavailable',
        0,
        'ظهرت عناوين داخلية (host) فقط بدون srflx',
        'تأكد من إتاحة UDP/STUN (stun.l.google.com:19302) على الشبكة.'
      );
    }
  }

  // 6. DNS Resolver Test
  if (fp.dnsResolverType) {
    const lowerDns = fp.dnsResolverType.toLowerCase();
    if (lowerDns.includes('vpn') || lowerDns.includes('proxy') || lowerDns.includes('hosting')) {
      pushSignal(
        'dns_resolver',
        fp.dnsResolverType,
        'risk',
        0.85,
        `محلل DNS خارج مزود الإنترنت (${fp.dnsResolverType})`,
        fp.dnsResolverName || '—'
      );
    } else {
      pushSignal(
        'dns_resolver',
        'ISP',
        'ok',
        0,
        'محلل DNS تابع لمزود الإنترنت (ISP)',
        fp.dnsResolverName || fp.dnsResolverType
      );
    }
  } else {
    pushSignal(
      'dns_resolver',
      'ISP / Unverified',
      'unavailable',
      0,
      'يتطلب خادم DNS مخصص أو ترويسة X-DNS-Resolver-Type',
      'من المتصفح وحده لا يمكن كشف عنوان محلل DNS مباشرة دون نطاق اختبار خاص.'
    );
  }

  // 7. Timezone Mismatch Test (global comparison of IP timezone vs browser timezone)
  const langLower = telemetry.languages.join(',').toLowerCase();
  const isArabicBrowser = langLower.includes('ar');
  const isUtcTz = telemetry.timezone === 'UTC' || telemetry.timezone === 'Etc/UTC';
  const normalizeTz = (tz: string) => tz.trim().toLowerCase().replace(/^etc\//, '');
  const ipTz = fp.ipTimezone ? normalizeTz(fp.ipTimezone) : null;
  const browserTz = telemetry.timezone ? normalizeTz(telemetry.timezone) : null;
  const tzRegion = (tz: string) => tz.split('/')[0] || tz;

  const exactIpTzMismatch = Boolean(
    ipTz &&
      browserTz &&
      browserTz !== 'unknown' &&
      ipTz !== browserTz &&
      // Allow minor city aliases inside the exact same continent (e.g. Europe/Berlin vs Europe/Vienna)
      tzRegion(ipTz) !== tzRegion(browserTz)
  );

  const geoMismatch =
    exactIpTzMismatch ||
    ((fp.geoCountry === 'DE' || fp.geoCountry === 'NL' || fp.geoCountry === 'US') &&
      (telemetry.timezone.startsWith('Africa/Cairo') ||
        telemetry.timezone.startsWith('Asia/Riyadh') ||
        telemetry.timezone.startsWith('Asia/Dubai'))) ||
    (fp.geoCountry === 'DE' && telemetry.timezone === 'UTC') ||
    (fp.geoCountry === 'NL' && telemetry.timezone !== 'Europe/Amsterdam' && !isUtcTz);

  if (geoMismatch || (isUtcTz && isArabicBrowser)) {
    pushSignal(
      'locale_consistency',
      'Mismatch',
      'risk',
      1,
      'عدم تطابق المنطقة الزمنية مع دولة عنوان IP',
      `Browser TZ=${telemetry.timezone} · IP TZ=${fp.ipTimezone ?? '—'} · Geo=${fp.geoCountry ?? '—'}`
    );
  } else {
    pushSignal(
      'locale_consistency',
      'Match',
      'ok',
      0,
      `متسق (${telemetry.timezone})`,
      `IP TZ=${fp.ipTimezone ?? '—'} · Geo=${fp.geoCountry ?? '—'} · اللغات: ${telemetry.languages.slice(0, 3).join(', ') || '—'}`
    );
  }

  // 8. IP Reputation Test
  if (fp.ipReputation) {
    const repLower = fp.ipReputation.toLowerCase();
    if (repLower.includes('hosting') || repLower.includes('proxy') || repLower.includes('bad')) {
      pushSignal(
        'ip_reputation',
        'Hosting',
        'risk',
        1,
        `سمعة العنوان: ${fp.ipReputation}`,
        fp.asnOrg || 'مصدر التقييم: ترويسة X-IP-Reputation'
      );
    } else if (repLower.includes('suspicious') || repLower.includes('vpn')) {
      pushSignal(
        'ip_reputation',
        'Suspicious',
        'warn',
        0.65,
        `سمعة العنوان: ${fp.ipReputation}`,
        fp.asnOrg || 'مصدر التقييم: ترويسة X-IP-Reputation'
      );
    } else {
      pushSignal(
        'ip_reputation',
        'Clean',
        'ok',
        0,
        `سمعة سليمة (${fp.ipReputation})`,
        fp.asnOrg || '—'
      );
    }
  } else {
    pushSignal(
      'ip_reputation',
      'Needs Feed',
      'unavailable',
      0,
      'لم تُمرَّر ترويسة سمعة IP (X-IP-Reputation)',
      'اربطها بقاعدة MaxMind / IPinfo / Cloudflare في السيرفر الأمامي.'
    );
  }

  // 9. IP Network Type Test
  if (fp.ipNetworkType) {
    const typeLower = fp.ipNetworkType.toLowerCase();
    if (
      typeLower.includes('datacenter') ||
      typeLower.includes('corporate') ||
      typeLower.includes('hosting')
    ) {
      pushSignal(
        'ip_network_type',
        'Datacenter / Corporate',
        'risk',
        0.95,
        `نوع الشبكة: ${fp.ipNetworkType}`,
        fp.asnOrg || '—'
      );
    } else if (typeLower.includes('mobile')) {
      pushSignal(
        'ip_network_type',
        'Mobile',
        'ok',
        0,
        'شبكة موبايل (Mobile)',
        fp.asnOrg || '—'
      );
    } else {
      pushSignal(
        'ip_network_type',
        'Residential',
        'ok',
        0,
        `شبكة سكنية (${fp.ipNetworkType})`,
        fp.asnOrg || '—'
      );
    }
  } else {
    pushSignal(
      'ip_network_type',
      'Needs Feed',
      'unavailable',
      0,
      'لم تُمرَّر ترويسة نوع الشبكة (X-IP-Type)',
      'يميز بين Residential / Mobile / Datacenter / Corporate عند ربط قاعدة ASN.'
    );
  }

  // 10. RDP or Virtual Machine Test
  const uaLower = obs.userAgent.toLowerCase();
  const chLower = obs.secChUa.toLowerCase();
  const headlessUa =
    uaLower.includes('headlesschrome') ||
    uaLower.includes('puppeteer') ||
    uaLower.includes('playwright') ||
    uaLower.includes('curl/') ||
    uaLower.includes('python-requests');
  const uaMismatch = uaLower.includes('firefox') && chLower.includes('chromium');
  const lowColorDepth = telemetry.colorDepth !== null && telemetry.colorDepth <= 16;

  if (telemetry.isSoftwareRenderer || telemetry.webdriver || headlessUa || uaMismatch) {
    pushSignal(
      'rdp_vm_check',
      'VM / RDP',
      'risk',
      1,
      telemetry.isSoftwareRenderer
        ? 'تم رصد معالج رسومي برمجي (VM / Software GPU)'
        : 'تم رصد بيئة أتمتة أو تضارب هوية',
      `GPU=${telemetry.webglRenderer || '—'} · webdriver=${String(telemetry.webdriver)} · color=${telemetry.colorDepth ?? '—'}bit`
    );
  } else if (
    lowColorDepth ||
    (telemetry.hardwareConcurrency !== null && telemetry.hardwareConcurrency <= 2)
  ) {
    pushSignal(
      'rdp_vm_check',
      'Suspicious',
      'warn',
      0.45,
      'مؤشرات موارد منخفضة أو عمق ألوان خاص بـ RDP',
      `Cores=${telemetry.hardwareConcurrency ?? '—'} · Color=${telemetry.colorDepth ?? '—'}bit · GPU=${telemetry.webglRenderer || '—'}`
    );
  } else {
    pushSignal(
      'rdp_vm_check',
      'Physical',
      'ok',
      0,
      'جهاز طبيعي بدون مؤشرات VM/RDP واضحة',
      `GPU=${telemetry.webglRenderer || '—'} · Cores=${telemetry.hardwareConcurrency ?? '—'}`
    );
  }

  // 11. Proxy Headers (exclude standard hosting/CDN edge headers like RFC 7239 Forwarded)
  const explicitProxyHeaders = obs.proxyHeadersFound.filter((h) => {
    const lower = h.toLowerCase();
    return lower !== 'forwarded' && lower !== 'true-client-ip';
  });
  if (
    explicitProxyHeaders.length > 0 ||
    obs.forwardedForHops >= DECISION_THRESHOLDS.forwardedHopsRisk
  ) {
    const ratio =
      explicitProxyHeaders.length > 0 &&
      obs.forwardedForHops >= DECISION_THRESHOLDS.forwardedHopsRisk
        ? 1
        : 0.7;
    pushSignal(
      'proxy_headers',
      'Proxy Headers',
      'risk',
      ratio,
      `${explicitProxyHeaders.length} ترويسة بروكسي · ${obs.forwardedForHops} قفزات`,
      `الترويسات المرصودة: ${explicitProxyHeaders.join(', ') || 'تعدد X-Forwarded-For غير اعتيادي'}`
    );
  } else if (obs.forwardedForHops === DECISION_THRESHOLDS.forwardedHopsWarn) {
    pushSignal(
      'proxy_headers',
      'Multi-Hop',
      'warn',
      0.25,
      `${obs.forwardedForHops} قفزات في X-Forwarded-For`,
      'قد يكون موازن أحمال سحابي/CDN عادي أو بروكسي وسيط.'
    );
  } else {
    pushSignal(
      'proxy_headers',
      'Direct',
      'ok',
      0,
      'لا توجد ترويسات بروكسي صريحة',
      `عدد القفزات في X-Forwarded-For: ${obs.forwardedForHops}`
    );
  }

  // 12. Velocity / Rate Check
  if (obs.attemptsLast5Min >= DECISION_THRESHOLDS.velocityRiskCount) {
    pushSignal(
      'velocity_check',
      'High Rate',
      'risk',
      1,
      `${obs.attemptsLast5Min} محاولات خلال 5 دقائق`,
      'معدل مرتفع من نفس عنوان IP يستدعي الحظر أو المراجعة.'
    );
  } else if (obs.attemptsLast5Min >= DECISION_THRESHOLDS.velocityWarnCount) {
    pushSignal(
      'velocity_check',
      'Elevated',
      'warn',
      0.5,
      `${obs.attemptsLast5Min} محاولات خلال 5 دقائق`,
      'معدل أعلى من المعتاد لنفس عنوان IP.'
    );
  } else {
    pushSignal(
      'velocity_check',
      'Normal',
      'ok',
      0,
      `طبيعي (${obs.attemptsLast5Min} محاولة / 5 د)`,
      'لا يوجد نشاط متكرر مريب من هذا العنوان.'
    );
  }

  let score = Math.min(100, Math.round(totalScore));
  const hasHardBlock = rules.autoBlockEnabled && hardBlockReasons.length > 0;
  if (hasHardBlock) {
    score = Math.max(score, rules.blockThreshold, 85);
  }

  let decision: Decision = 'allow';
  if (rules.autoBlockEnabled && (hasHardBlock || score >= rules.blockThreshold)) {
    decision = 'block';
  } else if (score >= rules.reviewThreshold) {
    decision = 'review';
  }

  const triggeredReasons = signals
    .filter((s) => s.status === 'risk' || s.status === 'warn')
    .map((s) => `${s.englishName}: ${s.verdict}`);

  return { score, decision, signals, triggeredReasons };
}
