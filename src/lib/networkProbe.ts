import type { ClientProbeTelemetry } from '../types/shield';

export interface ProbeProgressUpdate {
  step: 'http' | 'wss' | 'webrtc' | 'env' | 'done';
  label: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Math.round(raw * 10) / 10;
}

function jitter(values: number[]): number | null {
  // Need at least 2 valid samples to compute a meaningful jitter value
  if (values.length < 2) return null;
  let totalDiff = 0;
  for (let i = 1; i < values.length; i++) {
    totalDiff += Math.abs(values[i] - values[i - 1]);
  }
  return Math.round((totalDiff / (values.length - 1)) * 10) / 10;
}

function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === 'localhost' || ip === '::1' || ip.startsWith('127.')) return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.endsWith('.local')) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

function extractIpFromCandidate(candidate: string): string | null {
  const parts = candidate.split(/\s+/);
  const ip = parts[4];
  if (!ip) return null;
  if (/^[0-9a-fA-F.:]+$/.test(ip)) return ip;
  return null;
}

function detectWebGlRenderer(): {
  vendor: string;
  renderer: string;
  isSoftwareRenderer: boolean;
} {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl') ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { vendor: 'unavailable', renderer: 'unavailable', isSoftwareRenderer: false };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = ext
      ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '')
      : String(gl.getParameter(gl.VENDOR) || '');
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');

    const lower = `${vendor} ${renderer}`.toLowerCase();
    const softwareTokens = [
      'swiftshader',
      'llvmpipe',
      'softpipe',
      'software',
      'microsoft basic render',
      'vmware',
      'virtualbox',
      'parallels',
      'qemu',
      'virtio',
      'hyper-v',
      'subzero',
    ];
    const isSoftwareRenderer = softwareTokens.some((tok) => lower.includes(tok));
    return {
      vendor: vendor.slice(0, 120) || 'unknown',
      renderer: renderer.slice(0, 180) || 'unknown',
      isSoftwareRenderer,
    };
  } catch {
    return { vendor: 'blocked', renderer: 'blocked', isSoftwareRenderer: false };
  }
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-store', signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchObservedHttpIp(): Promise<string | null> {
  try {
    const res = await fetchWithTimeout('/api/probe/headers', 3000);
    if (!res.ok) return null;
    const data = (await res.json()) as { clientIp?: string };
    return typeof data.clientIp === 'string' && data.clientIp ? data.clientIp : null;
  } catch {
    return null;
  }
}

async function runHttpAndResourceTimingProbe(
  onRetry?: () => void
): Promise<{
  httpSamples: number[];
  httpRttMedianMs: number | null;
  tcpHandshakeMs: number | null;
  tlsHandshakeMs: number | null;
  handshakeSource: 'resource' | 'navigation' | 'none';
  dnsLookupMs: number | null;
  ttfbMs: number | null;
  nextHopProtocol: string;
  http3Supported: boolean | null;
  resourceTimingAvailable: boolean;
  httpError: string | null;
  httpStatusLast: number | null;
  httpRetryUsed: boolean;
}> {
  const httpSamples: number[] = [];
  let tcpHandshakeMs: number | null = null;
  let tlsHandshakeMs: number | null = null;
  let handshakeSource: 'resource' | 'navigation' | 'none' = 'none';
  let dnsLookupMs: number | null = null;
  let ttfbMs: number | null = null;
  let nextHopProtocol = 'unknown';
  let http3Supported: boolean | null = null;
  let resourceTimingAvailable = false;
  let httpError: string | null = null;
  let httpStatusLast: number | null = null;
  let httpRetryUsed = false;

  const canReadTiming =
    typeof performance !== 'undefined' && typeof performance.getEntriesByName === 'function';

  const executeSinglePing = async (sampleIdx: number): Promise<boolean> => {
    const cacheBust = `${Date.now()}_${sampleIdx}_${Math.random().toString(36).slice(2, 7)}`;
    const url = `/api/probe/ping?cb=${cacheBust}`;
    const start = performance.now();

    try {
      const res = await fetchWithTimeout(url, 4000);
      httpStatusLast = res.status;
      if (!res.ok) {
        httpError = `HTTP ${res.status}`;
        return false;
      }
      const data = (await res.json()) as { httpVersion?: string };
      httpSamples.push(Math.round((performance.now() - start) * 10) / 10);
      if (nextHopProtocol === 'unknown' && data.httpVersion) {
        nextHopProtocol = data.httpVersion === '2.0' ? 'h2' : `http/${data.httpVersion}`;
      }

      if (canReadTiming) {
        const fullUrl = new URL(url, window.location.origin).toString();
        const entries = performance.getEntriesByName(fullUrl) as PerformanceResourceTiming[];
        const entry = entries[entries.length - 1];
        if (entry) {
          resourceTimingAvailable = true;
          if (entry.nextHopProtocol) {
            nextHopProtocol = entry.nextHopProtocol;
            http3Supported = entry.nextHopProtocol.toLowerCase().startsWith('h3');
          }
          if (entry.domainLookupEnd > entry.domainLookupStart && dnsLookupMs === null) {
            dnsLookupMs = Math.round((entry.domainLookupEnd - entry.domainLookupStart) * 10) / 10;
          }
          if (entry.connectEnd > entry.connectStart && tcpHandshakeMs === null) {
            handshakeSource = 'resource';
            if (entry.secureConnectionStart > 0 && entry.secureConnectionStart >= entry.connectStart) {
              tcpHandshakeMs = Math.round((entry.secureConnectionStart - entry.connectStart) * 10) / 10;
              tlsHandshakeMs = Math.round((entry.connectEnd - entry.secureConnectionStart) * 10) / 10;
            } else {
              tcpHandshakeMs = Math.round((entry.connectEnd - entry.connectStart) * 10) / 10;
            }
          }
          if (entry.responseStart > entry.requestStart && ttfbMs === null) {
            ttfbMs = Math.round((entry.responseStart - entry.requestStart) * 10) / 10;
          }
        }
      }
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        httpError = 'انتهت مهلة الطلب (Timeout 4s)';
      } else {
        httpError = err instanceof Error ? err.message || 'خطأ شبكة' : 'تعذّر الوصول للخادم';
      }
      return false;
    }
  };

  for (let i = 0; i < 4; i++) {
    const ok = await executeSinglePing(i);
    if (!ok && i === 0 && !httpRetryUsed) {
      httpRetryUsed = true;
      onRetry?.();
      await new Promise((r) => window.setTimeout(r, 400));
      await executeSinglePing(i);
    }
  }

  // Clear stale error message if we gathered valid samples
  if (httpSamples.length > 0) {
    httpError = null;
  }

  // Fallback to Navigation Timing for initial TCP/TLS handshake when Keep-Alive reused the socket
  if (
    tcpHandshakeMs === null &&
    typeof performance !== 'undefined' &&
    typeof performance.getEntriesByType === 'function'
  ) {
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const nav = navEntries[0];
    if (nav) {
      if (nextHopProtocol === 'unknown' && nav.nextHopProtocol) {
        nextHopProtocol = nav.nextHopProtocol;
        http3Supported = nav.nextHopProtocol.toLowerCase().startsWith('h3');
      }
      if (nav.connectEnd > nav.connectStart) {
        handshakeSource = 'navigation';
        if (nav.secureConnectionStart > 0 && nav.secureConnectionStart >= nav.connectStart) {
          tcpHandshakeMs = Math.round((nav.secureConnectionStart - nav.connectStart) * 10) / 10;
          tlsHandshakeMs = Math.round((nav.connectEnd - nav.secureConnectionStart) * 10) / 10;
        } else {
          tcpHandshakeMs = Math.round((nav.connectEnd - nav.connectStart) * 10) / 10;
        }
      }
      if (dnsLookupMs === null && nav.domainLookupEnd > nav.domainLookupStart) {
        dnsLookupMs = Math.round((nav.domainLookupEnd - nav.domainLookupStart) * 10) / 10;
      }
    }
  }

  return {
    httpSamples,
    httpRttMedianMs: median(httpSamples),
    tcpHandshakeMs,
    tlsHandshakeMs,
    handshakeSource,
    dnsLookupMs,
    ttfbMs,
    nextHopProtocol,
    http3Supported,
    resourceTimingAvailable,
    httpError,
    httpStatusLast,
    httpRetryUsed,
  };
}

async function fetchChallengeToken(): Promise<string | null> {
  try {
    const res = await fetchWithTimeout('/api/probe/challenge', 4000);
    if (!res.ok) return null;
    const data = (await res.json()) as { challengeToken?: string };
    return typeof data.challengeToken === 'string' && data.challengeToken
      ? data.challengeToken
      : null;
  } catch {
    return null;
  }
}

function runSingleWebSocketAttempt(challengeToken: string | null): Promise<{
  connected: boolean;
  samples: number[];
  error: string | null;
  closeCode: number | null;
  serverVerified: boolean;
}> {
  return new Promise((resolve) => {
    const samples: number[] = [];
    let resolved = false;
    let opened = false;
    let closeCode: number | null = null;
    let errorMsg: string | null = null;
    let sampleTimer: number | null = null;
    let serverVerified = !challengeToken;
    let clientPingsDone = false;

    const finish = (connected: boolean) => {
      if (resolved) return;
      resolved = true;
      window.clearTimeout(connectTimer);
      if (sampleTimer !== null) window.clearTimeout(sampleTimer);
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
      resolve({
        connected,
        samples,
        error: samples.length > 0 ? null : errorMsg,
        closeCode,
        serverVerified,
      });
    };

    const maybeFinish = () => {
      if (clientPingsDone && serverVerified) {
        finish(true);
      }
    };

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/probe`);
    } catch {
      resolve({
        connected: false,
        samples: [],
        error: 'فشل إنشاء اتصال WebSocket',
        closeCode: null,
        serverVerified: false,
      });
      return;
    }

    // Separate handshake timeout (5s) from sampling timeout (5s)
    const connectTimer = window.setTimeout(() => {
      if (!opened) {
        errorMsg = 'انتهت مهلة فتح اتصال WebSocket (5s)';
        finish(false);
      }
    }, 5000);

    let seq = 0;
    const sendTimes = new Map<number, number>();
    const totalPings = 4;

    const sendNext = () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      seq += 1;
      sendTimes.set(seq, performance.now());
      ws.send(JSON.stringify({ type: 'ping', seq, clientTs: Date.now() }));
    };

    ws.onopen = () => {
      opened = true;
      window.clearTimeout(connectTimer);
      sampleTimer = window.setTimeout(() => {
        if (samples.length === 0) {
          errorMsg = 'انتهت مهلة استجابة WebSocket (5s)';
        }
        finish(samples.length > 0);
      }, 5000);
      if (challengeToken) {
        ws.send(JSON.stringify({ type: 'init', challengeToken }));
      }
      sendNext();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { type?: string; seq?: number };
        if (msg.type === 'server_ping' && typeof msg.seq === 'number') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'server_pong', seq: msg.seq }));
          }
          return;
        }
        if (msg.type === 'server_probe_done') {
          serverVerified = true;
          maybeFinish();
          return;
        }
        if (msg.type === 'init:error') {
          serverVerified = false;
          errorMsg = 'تعذّر التحقق من رمز الفحص على الخادم';
          finish(false);
          return;
        }
        if (msg.type === 'pong' && typeof msg.seq === 'number') {
          const started = sendTimes.get(msg.seq);
          if (started !== undefined) {
            samples.push(Math.round((performance.now() - started) * 10) / 10);
          }
          if (seq < totalPings) {
            sendNext();
          } else {
            clientPingsDone = true;
            maybeFinish();
          }
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = () => {
      if (!errorMsg) {
        errorMsg = opened ? 'انقطع اتصال WebSocket' : 'تم رفض أو حجب ترقية WebSocket';
      }
    };

    ws.onclose = (ev) => {
      closeCode = ev.code || null;
      if (!resolved) {
        if (samples.length === 0 && !errorMsg) {
          errorMsg = `أُغلق اتصال WebSocket (code ${ev.code})`;
        }
        finish(samples.length > 0);
      }
    };
  });
}

async function runWebSocketLatencyProbe(
  challengeToken: string | null,
  onRetry?: () => void
): Promise<{
  connected: boolean;
  samples: number[];
  medianMs: number | null;
  jitterMs: number | null;
  wssError: string | null;
  wssCloseCode: number | null;
  wssRetryUsed: boolean;
}> {
  let attempt = await runSingleWebSocketAttempt(challengeToken);
  let wssRetryUsed = false;

  if (!attempt.connected && attempt.samples.length === 0) {
    wssRetryUsed = true;
    onRetry?.();
    await new Promise((r) => window.setTimeout(r, 400));
    attempt = await runSingleWebSocketAttempt(challengeToken);
  }

  return {
    connected: attempt.connected && attempt.serverVerified,
    samples: attempt.samples,
    medianMs: median(attempt.samples),
    jitterMs: jitter(attempt.samples),
    wssError: attempt.error,
    wssCloseCode: attempt.closeCode,
    wssRetryUsed,
  };
}

function runWebRtcProbe(): Promise<{
  available: boolean;
  host: number;
  srflx: number;
  relay: number;
  publicIps: string[];
  error: string | null;
}> {
  return new Promise((resolve) => {
    const PeerConn =
      window.RTCPeerConnection ||
      (window as unknown as { webkitRTCPeerConnection?: typeof RTCPeerConnection })
        .webkitRTCPeerConnection;

    if (!PeerConn) {
      resolve({
        available: false,
        host: 0,
        srflx: 0,
        relay: 0,
        publicIps: [],
        error: 'RTCPeerConnection غير مدعوم أو معطّل',
      });
      return;
    }

    let host = 0;
    let srflx = 0;
    let relay = 0;
    const publicIps = new Set<string>();
    let done = false;
    let pc: RTCPeerConnection | null = null;

    const finish = (error: string | null = null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      try {
        pc?.close();
      } catch {
        // Ignore
      }
      resolve({
        available: true,
        host,
        srflx,
        relay,
        publicIps: Array.from(publicIps).slice(0, 6),
        error,
      });
    };

    const timer = window.setTimeout(() => finish(), 1800);

    try {
      pc = new PeerConn({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pc.createDataChannel('probe');
      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          finish();
          return;
        }
        const cand = e.candidate.candidate || '';
        const ip = extractIpFromCandidate(cand);
        if (cand.includes(' typ host')) host++;
        else if (cand.includes(' typ srflx')) {
          srflx++;
          if (ip && !isPrivateIp(ip)) publicIps.add(ip);
        } else if (cand.includes(' typ relay')) {
          relay++;
        }
      };
      pc.createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish('فشل إنشاء عرض WebRTC'));
    } catch {
      finish('تم منع WebRTC من إعدادات المتصفح');
    }
  });
}

export interface VerifiedProbeResult {
  challengeToken: string | null;
  telemetry: ClientProbeTelemetry;
}

export async function runVerifiedNetworkProbe(
  onProgress?: (update: ProbeProgressUpdate) => void,
  simulatedProfile: 'none' | 'proxy_datacenter' | 'vpn_high_latency' = 'none'
): Promise<VerifiedProbeResult> {
  const startedAt = performance.now();

  onProgress?.({ step: 'http', label: 'فحص TLS/TCP RTT وبروتوكول HTTP/3 (QUIC)...' });
  const [challengeToken, httpRes, observedHttpIp] = await Promise.all([
    fetchChallengeToken(),
    runHttpAndResourceTimingProbe(() =>
      onProgress?.({ step: 'http', label: 'إعادة محاولة فحص HTTP...' })
    ),
    fetchObservedHttpIp(),
  ]);

  onProgress?.({ step: 'wss', label: 'قياس زمن استجابة WebSocket (WSS vs TCP)...' });
  const wssRes = await runWebSocketLatencyProbe(challengeToken, () =>
    onProgress?.({ step: 'wss', label: 'إعادة محاولة اتصال WebSocket...' })
  );

  onProgress?.({ step: 'webrtc', label: 'فحص تسرّب WebRTC عبر STUN/ICE...' });
  const webrtcRes = await runWebRtcProbe();

  onProgress?.({ step: 'env', label: 'فحص المنطقة الزمنية وبصمة WebGL / VM / RDP...' });
  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
    } catch {
      return 'unknown';
    }
  })();

  const webgl = detectWebGlRenderer();
  const nav = navigator as Navigator & { deviceMemory?: number; webdriver?: boolean };
  const telemetry: ClientProbeTelemetry = {
    wssRttMedianMs: wssRes.medianMs,
    wssRttJitterMs: wssRes.jitterMs,
    wssSamples: wssRes.samples,
    wssConnected: wssRes.connected,
    httpRttMedianMs: httpRes.httpRttMedianMs,
    httpSamples: httpRes.httpSamples,
    tcpHandshakeMs: httpRes.tcpHandshakeMs,
    tlsHandshakeMs: httpRes.tlsHandshakeMs,
    handshakeSource: httpRes.handshakeSource,
    dnsLookupMs: httpRes.dnsLookupMs,
    ttfbMs: httpRes.ttfbMs,
    nextHopProtocol: httpRes.nextHopProtocol,
    http3Supported: httpRes.http3Supported,
    resourceTimingAvailable: httpRes.resourceTimingAvailable,
    webrtcAvailable: webrtcRes.available,
    webrtcHostCandidates: webrtcRes.host,
    webrtcSrflxCandidates: webrtcRes.srflx,
    webrtcRelayCandidates: webrtcRes.relay,
    webrtcPublicIps: webrtcRes.publicIps,
    webrtcError: webrtcRes.error,
    timezone,
    timezoneOffsetMin: new Date().getTimezoneOffset(),
    languages: Array.isArray(navigator.languages) ? [...navigator.languages] : [navigator.language],
    webdriver: Boolean(nav.webdriver),
    hardwareConcurrency:
      typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    colorDepth: typeof window.screen.colorDepth === 'number' ? window.screen.colorDepth : null,
    devicePixelRatio:
      typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : null,
    webglVendor: webgl.vendor,
    webglRenderer: webgl.renderer,
    isSoftwareRenderer: webgl.isSoftwareRenderer,
    probeDurationMs: Math.round(performance.now() - startedAt),
    httpError: httpRes.httpError,
    httpStatusLast: httpRes.httpStatusLast,
    httpRetryUsed: httpRes.httpRetryUsed,
    wssError: wssRes.wssError,
    wssCloseCode: wssRes.wssCloseCode,
    wssRetryUsed: wssRes.wssRetryUsed,
    observedHttpIp,
    simulatedProfile,
  };

  onProgress?.({ step: 'done', label: 'اكتملت الفحوصات.' });
  return { challengeToken, telemetry };
}

export async function runNetworkProbe(
  onProgress?: (update: ProbeProgressUpdate) => void,
  simulatedProfile: 'none' | 'proxy_datacenter' | 'vpn_high_latency' = 'none'
): Promise<ClientProbeTelemetry> {
  const { telemetry } = await runVerifiedNetworkProbe(onProgress, simulatedProfile);
  return telemetry;
}
