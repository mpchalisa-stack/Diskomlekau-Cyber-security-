import type { DeviceTelemetry, PermissionMatrix, PermissionStateValue } from '../types/audit';

function parseOsAndBrowser(ua: string): { osGuess: string; browserGuess: string; deviceLabel: string } {
  let osGuess = 'OS Tidak Dikenal';
  let deviceLabel = 'Perangkat Mobile';

  const androidMatch = ua.match(/Android\s([0-9.]+)/i);
  const iosMatch = ua.match(/OS\s([0-9_]+)\slike Mac OS X/i);
  const modelMatch = ua.match(/Android[^;]*;\s*([^;)]+)\s*(?:Build|\))/i);

  if (androidMatch) {
    osGuess = `Android ${androidMatch[1]}`;
    deviceLabel = modelMatch ? modelMatch[1].trim() : 'Smartphone Android';
  } else if (iosMatch) {
    osGuess = `iOS ${iosMatch[1].replace(/_/g, '.')}`;
    deviceLabel = /iPad/i.test(ua) ? 'Apple iPad' : 'Apple iPhone';
  } else if (/Windows NT 10\.0/i.test(ua)) {
    osGuess = 'Windows 10/11';
    deviceLabel = 'Workstation Windows';
  } else if (/Mac OS X/i.test(ua)) {
    osGuess = 'macOS';
    deviceLabel = 'Workstation Mac';
  } else if (/Linux/i.test(ua)) {
    osGuess = 'Linux';
    deviceLabel = 'Perangkat Linux';
  }

  let browserGuess = 'Browser Standar';
  if (/EdgA?\/([0-9.]+)/i.test(ua)) {
    const m = ua.match(/EdgA?\/([0-9.]+)/i);
    browserGuess = `Microsoft Edge ${m?.[1] ?? ''}`.trim();
  } else if (/Chrome\/([0-9.]+)/i.test(ua) && !/OPR|Brave/i.test(ua)) {
    const m = ua.match(/Chrome\/([0-9.]+)/i);
    browserGuess = `Chrome ${m?.[1] ?? ''}`.trim();
  } else if (/Firefox\/([0-9.]+)/i.test(ua)) {
    const m = ua.match(/Firefox\/([0-9.]+)/i);
    browserGuess = `Firefox ${m?.[1] ?? ''}`.trim();
  } else if (/Version\/([0-9.]+).*Safari/i.test(ua)) {
    const m = ua.match(/Version\/([0-9.]+)/i);
    browserGuess = `Safari ${m?.[1] ?? ''}`.trim();
  }

  return { osGuess, browserGuess, deviceLabel };
}

async function queryPermission(name: string): Promise<PermissionStateValue> {
  if (typeof navigator === 'undefined') return 'unsupported';
  if (name === 'notifications' && typeof Notification !== 'undefined') {
    const perm = Notification.permission;
    if (perm === 'granted') return 'granted';
    if (perm === 'denied') return 'denied';
    return 'prompt';
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'unsupported';
  }
  try {
    const status = await navigator.permissions.query({ name: name as PermissionName });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export async function collectPermissionsMatrix(): Promise<PermissionMatrix> {
  const [camera, microphone, geolocation, clipboardRead, notifications] = await Promise.all([
    queryPermission('camera'),
    queryPermission('microphone'),
    queryPermission('geolocation'),
    queryPermission('clipboard-read'),
    queryPermission('notifications'),
  ]);

  return {
    camera,
    microphone,
    geolocation,
    clipboardRead,
    notifications,
  };
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (ip.endsWith('.local')) return true;
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip)) return true;
  if (/^127\./.test(ip) || /^169\.254\./.test(ip) || ip === '::1') return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe80:/i.test(ip)) return true;
  return false;
}

export async function detectWebRtcIpLeak(): Promise<{
  localIps: string[];
  publicIps: string[];
  leakDetected: boolean;
  note: string;
}> {
  if (typeof RTCPeerConnection === 'undefined') {
    return {
      localIps: [],
      publicIps: [],
      leakDetected: false,
      note: 'WebRTC tidak didukung oleh browser perangkat ini.',
    };
  }

  return new Promise((resolve) => {
    const localSet = new Set<string>();
    const publicSet = new Set<string>();
    let settled = false;

    const iceServers: RTCIceServer[] = navigator.onLine
      ? [{ urls: 'stun:stun.l.google.com:19302' }]
      : [];

    let pc: RTCPeerConnection | null = null;
    try {
      pc = new RTCPeerConnection({ iceServers });
      pc.createDataChannel('dcs-leak-probe');
    } catch {
      resolve({
        localIps: [],
        publicIps: [],
        leakDetected: false,
        note: 'Browser memblokir inisialisasi probe WebRTC ICE.',
      });
      return;
    }

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        pc?.close();
      } catch {
        // ignore close error
      }
      const localIps = Array.from(localSet);
      const publicIps = Array.from(publicSet);
      const leakDetected = localIps.length > 0 || publicIps.length > 0;
      let note = 'Tidak ditemukan kebocoran alamat IP mentah via WebRTC ICE (dilindungi mDNS/browser).';
      if (publicIps.length > 0 && localIps.length > 0) {
        note = `Terdeteksi ${localIps.length} IP lokal & ${publicIps.length} IP publik terekspos melalui kandidat WebRTC ICE.`;
      } else if (publicIps.length > 0) {
        note = `Terdeteksi IP publik (${publicIps.join(', ')}) terekspos melalui WebRTC STUN ICE.`;
      } else if (localIps.length > 0) {
        note = `Terdeteksi IP lokal jaringan (${localIps.join(', ')}) terekspos melalui WebRTC host candidate.`;
      }
      resolve({ localIps, publicIps, leakDetected, note });
    };

    const timer = window.setTimeout(finish, 2400);

    pc.onicecandidate = (event) => {
      if (!event.candidate) {
        window.clearTimeout(timer);
        finish();
        return;
      }
      const cand = event.candidate.candidate || '';
      const ipv4Regex = /\b((?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
      const mdnsRegex = /\b[a-f0-9-]{8,}\.local\b/gi;
      const ipv4Matches = cand.match(ipv4Regex) || [];
      const mdnsMatches = cand.match(mdnsRegex) || [];

      for (const ip of ipv4Matches) {
        if (ip === '0.0.0.0') continue;
        if (isPrivateOrLocalIp(ip)) {
          localSet.add(ip);
        } else {
          publicSet.add(ip);
        }
      }
      for (const host of mdnsMatches) {
        localSet.add(host);
      }
    };

    pc.createOffer()
      .then((offer) => pc!.setLocalDescription(offer))
      .catch(() => {
        window.clearTimeout(timer);
        finish();
      });
  });
}

async function measureLocalPingMs(): Promise<number | null> {
  if (!navigator.onLine) return null;
  const start = performance.now();
  try {
    await fetch('/manifest.json?probe=' + Date.now(), {
      method: 'HEAD',
      cache: 'no-store',
    });
    return Math.max(1, Math.round(performance.now() - start));
  } catch {
    return null;
  }
}

export async function collectDeviceTelemetry(): Promise<DeviceTelemetry> {
  const ua = navigator.userAgent || '';
  const { osGuess, browserGuess, deviceLabel } = parseOsAndBrowser(ua);

  interface BatteryManagerLike {
    level: number;
    charging: boolean;
  }
  interface NetworkInformationLike {
    type?: string;
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
  }

  let batteryLevel: number | null = null;
  let batteryCharging: boolean | null = null;
  const navAny = navigator as Navigator & {
    getBattery?: () => Promise<BatteryManagerLike>;
    connection?: NetworkInformationLike;
    deviceMemory?: number;
  };

  if (typeof navAny.getBattery === 'function') {
    try {
      const bat = await navAny.getBattery();
      batteryLevel = Math.round(bat.level * 100);
      batteryCharging = bat.charging;
    } catch {
      // ignore unsupported battery API
    }
  }

  const conn = navAny.connection;
  const [permissions, webrtc, pingLatencyMs] = await Promise.all([
    collectPermissionsMatrix(),
    detectWebRtcIpLeak(),
    measureLocalPingMs(),
  ]);

  return {
    deviceLabel,
    userAgent: ua,
    platform: navigator.platform || 'Tidak diketahui',
    osGuess,
    browserGuess,
    screenResolution: `${window.screen.width} × ${window.screen.height}`,
    viewportSize: `${window.innerWidth} × ${window.innerHeight}`,
    devicePixelRatio: window.devicePixelRatio || 1,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemoryGb: navAny.deviceMemory ?? null,
    batteryLevel,
    batteryCharging,
    networkType: conn?.type || (navigator.onLine ? 'wifi/seluler' : 'offline'),
    effectiveType: conn?.effectiveType || 'tidak tersedia',
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : null,
    pingLatencyMs,
    isOnline: navigator.onLine,
    webrtcLocalIps: webrtc.localIps,
    webrtcPublicIps: webrtc.publicIps,
    webrtcLeakDetected: webrtc.leakDetected,
    webrtcScanNote: webrtc.note,
    permissions,
    collectedAt: new Date().toISOString(),
  };
}
