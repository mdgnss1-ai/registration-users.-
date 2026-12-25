export type Decision = 'allow' | 'review' | 'block';

export type SignalId =
  | 'wss_tcp_delta'
  | 'tls_tcp_ratio'
  | 'http3_quic'
  | 'tcp_fingerprint'
  | 'webrtc_check'
  | 'dns_resolver'
  | 'locale_consistency'
  | 'ip_reputation'
  | 'ip_network_type'
  | 'rdp_vm_check'
  | 'proxy_headers'
  | 'velocity_check';

export interface SignalRule {
  id: SignalId;
  label: string;
  englishName: string;
  description: string;
  category: 'core' | 'extra';
  enabled: boolean;
  weight: number;
}

export interface ShieldRulesConfig {
  blockThreshold: number;
  reviewThreshold: number;
  autoBlockEnabled: boolean;
  signals: SignalRule[];
}

export interface SignalResult {
  id: SignalId;
  label: string;
  englishName: string;
  verdict: string;
  category: 'core' | 'extra';
  status: 'ok' | 'warn' | 'risk' | 'unavailable';
  scoreAdded: number;
  maxWeight: number;
  summary: string;
  detail: string;
}

export interface ClientProbeTelemetry {
  wssRttMedianMs: number | null;
  wssRttJitterMs: number | null;
  wssSamples: number[];
  wssConnected: boolean;
  httpRttMedianMs: number | null;
  httpSamples: number[];
  tcpHandshakeMs: number | null;
  tlsHandshakeMs: number | null;
  handshakeSource: 'resource' | 'navigation' | 'none';
  dnsLookupMs: number | null;
  ttfbMs: number | null;
  nextHopProtocol: string;
  http3Supported: boolean | null;
  resourceTimingAvailable: boolean;
  webrtcAvailable: boolean;
  webrtcHostCandidates: number;
  webrtcSrflxCandidates: number;
  webrtcRelayCandidates: number;
  webrtcPublicIps: string[];
  webrtcError: string | null;
  timezone: string;
  timezoneOffsetMin: number;
  languages: string[];
  webdriver: boolean;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  screenResolution: string;
  colorDepth: number | null;
  devicePixelRatio: number | null;
  webglVendor: string;
  webglRenderer: string;
  isSoftwareRenderer: boolean;
  probeDurationMs: number;
  httpError?: string | null;
  httpStatusLast?: number | null;
  httpRetryUsed?: boolean;
  wssError?: string | null;
  wssCloseCode?: number | null;
  wssRetryUsed?: boolean;
  observedHttpIp?: string | null;
  simulatedProfile?: 'none' | 'proxy_datacenter' | 'vpn_high_latency';
}

export interface ServerNetworkObservation {
  clientIp: string;
  ipVersion: string;
  remotePort: number | null;
  httpVersion: string;
  proxyHeadersFound: string[];
  forwardedForHops: number;
  upstreamFingerprint: {
    p0fOs: string | null;
    tcpTtl: string | null;
    ja4: string | null;
    ja3: string | null;
    geoCountry: string | null;
    asnOrg: string | null;
    dnsResolverType: string | null;
    dnsResolverName: string | null;
    ipReputation: string | null;
    ipNetworkType: string | null;
    ipTimezone?: string | null;
  };
  acceptLanguage: string;
  userAgent: string;
  secChUa: string;
  secChUaMobile: string;
  attemptsLast5Min: number;
}

export interface RegistrationEvent {
  id: string;
  createdAt: string;
  fullName: string;
  email: string;
  decision: Decision;
  source?: 'register' | 'wall';
  wallId?: string;
  overrideApplied: 'allow' | 'block' | null;
  score: number;
  blockThresholdUsed: number;
  reviewThresholdUsed: number;
  testMode: boolean;
  testProfile: 'none' | 'proxy_datacenter' | 'vpn_high_latency';
  clientIp: string;
  userAgent: string;
  protocol: string;
  wssMedianMs: number | null;
  httpMedianMs: number | null;
  tcpHandshakeMs: number | null;
  tlsHandshakeMs: number | null;
  signals: SignalResult[];
  serverObservation: ServerNetworkObservation;
  clientTelemetry: ClientProbeTelemetry;
}

export interface IpOverride {
  ip: string;
  action: 'allow' | 'block';
  note: string;
  createdAt: string;
}

export interface ShieldSettings {
  redirectUrl: string;
  wallLink: string;
}

export const DEFAULT_REDIRECT_URL = '/earn';

export const DEFAULT_SIGNAL_RULES: SignalRule[] = [
  {
    id: 'wss_tcp_delta',
    label: 'مقارنة زمن WSS مقابل TCP/HTTP',
    englishName: 'WSS vs TCP Latency Test',
    description: 'يقيس نسبة التفاوت وتذبذب WebSocket مقارنةً بـ HTTP/TCP لتجنب الإنذارات الكاذبة ورصد الأنفاق.',
    category: 'core',
    enabled: true,
    weight: 26,
  },
  {
    id: 'tls_tcp_ratio',
    label: 'نسبة مصافحة TLS إلى TCP RTT',
    englishName: 'TLS vs TCP RTT Test',
    description: 'يفحص أزمنة Resource وNavigation Timing لرصد اعتراض SSL أو طبقة نفق مشفرة.',
    category: 'core',
    enabled: true,
    weight: 22,
  },
  {
    id: 'http3_quic',
    label: 'اتصال HTTP/3 (QUIC)',
    englishName: 'HTTP/3 (QUIC) Connectivity Test',
    description: 'يتحقق من دعم QUIC عبر UDP/443؛ البروكسيات التقليدية غالباً تمنعه أو تهبط إلى HTTP/1.1.',
    category: 'core',
    enabled: true,
    weight: 14,
  },
  {
    id: 'tcp_fingerprint',
    label: 'بصمة TCP/IP',
    englishName: 'TCP/IP Fingerprint Test',
    description: 'يقرأ بصمة الشبكة القادمة من طبقة الخادم (p0f / TTL / JA4) لمقارنتها بـ User-Agent.',
    category: 'core',
    enabled: true,
    weight: 24,
  },
  {
    id: 'webrtc_check',
    label: 'تسرّب عنوان IP عبر WebRTC',
    englishName: 'WebRTC IP Leak Test',
    description: 'يقارن العناوين العامة المكتشفة عبر STUN/ICE بعنوان IP المرصود على الخادم.',
    category: 'extra',
    enabled: true,
    weight: 24,
  },
  {
    id: 'dns_resolver',
    label: 'فحص محلل DNS',
    englishName: 'DNS Resolver Test',
    description: 'يحدّد إن كان DNS تابعاً لمزود الإنترنت (ISP) أم خادماً عاماً أو نفق VPN عند توفر الترويسة.',
    category: 'extra',
    enabled: true,
    weight: 14,
  },
  {
    id: 'locale_consistency',
    label: 'عدم تطابق المنطقة الزمنية',
    englishName: 'Timezone Mismatch Test',
    description: 'يقارن المنطقة الزمنية في المتصفح مع دولة الاتصال ولغة التصفح.',
    category: 'extra',
    enabled: true,
    weight: 18,
  },
  {
    id: 'ip_reputation',
    label: 'سمعة عنوان IP',
    englishName: 'IP Reputation Test',
    description: 'يكشف عناوين الاستضافة (Hosting) والبروكسيات المعروفة عبر بيانات السيرفر الأمامي.',
    category: 'extra',
    enabled: true,
    weight: 26,
  },
  {
    id: 'ip_network_type',
    label: 'نوع شبكة عنوان IP',
    englishName: 'IP Network Type Test',
    description: 'يميّز بين الشبكة السكنية (Residential) والموبايل ومراكز البيانات والشركات (Datacenter / Corporate).',
    category: 'extra',
    enabled: true,
    weight: 20,
  },
  {
    id: 'rdp_vm_check',
    label: 'كشف RDP أو الأجهزة الافتراضية',
    englishName: 'RDP or Virtual Machine Test',
    description: 'يفحص معالج WebGL البرمجي وعمق الألوان ومؤشرات سطح المكتب البعيد والأتمتة.',
    category: 'extra',
    enabled: true,
    weight: 22,
  },
  {
    id: 'proxy_headers',
    label: 'ترويسات البروكسي وسلسلة القفزات',
    englishName: 'Proxy Headers Check',
    description: 'يكشف Via وForwarded وتعدد القفزات داخل X-Forwarded-For.',
    category: 'extra',
    enabled: true,
    weight: 26,
  },
  {
    id: 'velocity_check',
    label: 'معدل محاولات التسجيل',
    englishName: 'Rate Velocity Check',
    description: 'يرفع درجة الخطر عند تكرار التسجيل من نفس عنوان IP خلال 5 دقائق.',
    category: 'extra',
    enabled: true,
    weight: 20,
  },
];

export const DEFAULT_RULES_CONFIG: ShieldRulesConfig = {
  blockThreshold: 60,
  reviewThreshold: 35,
  autoBlockEnabled: true,
  signals: DEFAULT_SIGNAL_RULES,
};
