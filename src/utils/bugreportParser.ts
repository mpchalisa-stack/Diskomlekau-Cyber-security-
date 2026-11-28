import type { BugreportSummary, IoCRule, LogFinding } from '../types/audit';

export const DEFAULT_IOC_RULES: IoCRule[] = [
  {
    id: 'IOC-BANK-01',
    category: 'banking_malware',
    severity: 'critical',
    title: 'Penyalahgunaan AccessibilityService Non-Sistem',
    description:
      'Terdeteksi binding atau aktivasi AccessibilityService oleh paket pihak ketiga. Teknik ini sering digunakan trojan perbankan untuk membaca layar m-banking dan melakukan klik otomatis.',
    patternSource:
      '(?:Enabled\\s+accessibility\\s+services|BIND_ACCESSIBILITY_SERVICE|AccessibilityManagerService.*(?:com\\.|org\\.|net\\.)(?!google\\.android|android\\.|samsung\\.|miui\\.|coloros\\.|oplus\\.))',
    flags: 'i',
    remediation:
      'Buka Setelan > Aksesibilitas dan segera nonaktifkan layanan aksesibilitas dari aplikasi tidak dikenal, lalu hapus instalasinya.',
  },
  {
    id: 'IOC-BANK-02',
    category: 'banking_malware',
    severity: 'critical',
    title: 'Izin Pembacaan / Penyadapan SMS OTP',
    description:
      'Log menunjukkan aktivitas atau pemberian izin READ_SMS / RECEIVE_SMS / SmsReceiver yang berisiko mencegat kode OTP perbankan dan autentikasi dua faktor.',
    patternSource:
      '(?:android\\.permission\\.(?:READ_SMS|RECEIVE_SMS|RECEIVE_WAP_PUSH)|SmsReceiver|Telephony\\.Sms\\.Intents\\.SMS_RECEIVED)',
    flags: 'i',
    remediation:
      'Cabut izin SMS pada aplikasi non-pesan bawaan melalui Pengelola Izin Android dan aktifkan OTP berbasis aplikasi authenticator.',
  },
  {
    id: 'IOC-BANK-03',
    category: 'banking_malware',
    severity: 'high',
    title: 'Penyadapan Notifikasi (NotificationListenerService)',
    description:
      'Terdeteksi layanan pendengar notifikasi yang memungkinkan aplikasi membaca pesan WhatsApp, email, dan notifikasi OTP perbankan.',
    patternSource:
      '(?:BIND_NOTIFICATION_LISTENER_SERVICE|enabled_notification_listeners|NotificationListenerService)',
    flags: 'i',
    remediation:
      'Periksa Setelan > Akses Notifikasi dan cabut akses dari aplikasi selain layanan sistem atau smartwatch resmi.',
  },
  {
    id: 'IOC-BANK-04',
    category: 'banking_malware',
    severity: 'high',
    title: 'Overlay Layar & Proyeksi Layar (Screen Capture / Tapjacking)',
    description:
      'Indikasi izin SYSTEM_ALERT_WINDOW / TYPE_APPLICATION_OVERLAY atau MediaProjection yang dapat menutupi layar login perbankan atau merekam layar secara diam-diam.',
    patternSource:
      '(?:SYSTEM_ALERT_WINDOW|TYPE_APPLICATION_OVERLAY|MediaProjection|createVirtualDisplay)',
    flags: 'i',
    remediation:
      'Periksa izin "Tampilkan di atas aplikasi lain" dan cabut untuk aplikasi mencurigakan.',
  },
  {
    id: 'IOC-SIDE-01',
    category: 'sideloading',
    severity: 'high',
    title: 'Jejak Sideloading APK dari Sumber Luar Play Store',
    description:
      'Tercatat instalasi paket APK melalui PackageInstaller yang dipicu dari WhatsApp, Telegram, Browser, atau ADB (bukan Play Store resmi).',
    patternSource:
      '(?:InitiatingPackageName=(?:com\\.whatsapp|org\\.telegram|com\\.android\\.chrome|com\\.sec\\.android\\.app\\.sbrowser)|packageinstaller.*(?:whatsapp|telegram|download)|pm\\s+install\\s+-|adb\\s+install)',
    flags: 'i',
    remediation:
      'Verifikasi seluruh APK yang terpasang di luar Play Store, jalankan pemindaian Google Play Protect, dan hapus aplikasi hasil unduhan tautan pesan.',
  },
  {
    id: 'IOC-SIDE-02',
    category: 'sideloading',
    severity: 'critical',
    title: 'Artefak APK Ekstensi Ganda / Umpan Dokumen',
    description:
      'Ditemukan referensi file APK yang menyamar sebagai dokumen resmi (.pdf.apk, .jpg.apk, undangan, surat tilang, atau resi paket).',
    patternSource:
      '(?:[\\w.-]+\\.(?:pdf|jpg|jpeg|png|doc|docx|xls|xlsx|zip)\\.apk|(?:undangan|surat[_-]?tilang|resi[_-]?paket|tagihan)[\\w.-]*\\.apk)',
    flags: 'i',
    remediation:
      'Segera putus koneksi internet (Mode Pesawat) jika APK umpan tersebut sempat terpasang, dan lakukan pembersihan menyeluruh.',
  },
  {
    id: 'IOC-SYS-01',
    category: 'system_anomaly',
    severity: 'high',
    title: 'Crash Loop Proses Sistem / Potensi Eksploitasi Memori',
    description:
      'Terjadi crash berulang pada proses inti sistem (system_server, zygote, media, atau tombstone SIGSEGV) yang dapat mengindikasikan upaya eksploitasi zero-click.',
    patternSource:
      '(?:FATAL\\s+EXCEPTION\\s+IN\\s+SYSTEM\\s+PROCESS|Process\\s+(?:system_server|zygote|mediaserver|com\\.android\\.phone)\\s+has\\s+died|Build\\s+fingerprint:.*tombstone|signal\\s+11\\s+\\(SIGSEGV\\))',
    flags: 'i',
    remediation:
      'Periksa pembaruan patch keamanan OS terbaru, restart perangkat ke Safe Mode, dan serahkan log lengkap ke tim forensik digital.',
  },
  {
    id: 'IOC-MITM-01',
    category: 'mitm_c2',
    severity: 'critical',
    title: 'Sertifikat Otoritas Asing (User CA Certificate / MITM)',
    description:
      'Ditemukan jejak sertifikat CA buatan pengguna atau proxy intersepsi TLS (mitmproxy, Charles, Burp, Fiddler) yang memungkinkan penyadapan lalu lintas terenkripsi HTTPS.',
    patternSource:
      '(?:/data/misc/user/\\d+/cacerts-added|UserAddedCA|mitmproxy|Charles\\s+Proxy|PortSwigger|FiddlerRoot)',
    flags: 'i',
    remediation:
      'Buka Setelan > Keamanan > Enkripsi & Kredensial > Kredensial Tepercaya (Tab Pengguna) dan hapus seluruh sertifikat CA yang tidak dikenal.',
  },
  {
    id: 'IOC-MITM-02',
    category: 'mitm_c2',
    severity: 'critical',
    title: 'Indikasi Eksfiltrasi ke Telegram Bot API / Endpoint C2',
    description:
      'Log mencatat panggilan ke api.telegram.org/bot atau domain tunneling C2 (ngrok/duckdns) yang umum dipakai malware pencuri OTP untuk mengirim data korban.',
    patternSource:
      '(?:api\\.telegram\\.org\\/bot[0-9]+:[A-Za-z0-9_-]+|(?:ngrok\\.io|ngrok-free\\.app|duckdns\\.org|serveo\\.net))',
    flags: 'i',
    remediation:
      'Identifikasi paket aplikasi pengirim trafik, isolasi perangkat dari jaringan segera, dan ganti seluruh kredensial perbankan/kedinasan dari perangkat lain.',
  },
];

function extractIndicator(line: string): string {
  const pkgMatch = line.match(/\b((?:com|org|net|id)\.[a-z0-9_]+(?:\.[a-z0-9_]+)+)\b/i);
  if (pkgMatch) return pkgMatch[1];
  const urlMatch = line.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) return urlMatch[0];
  return line.trim().slice(0, 64);
}

export async function analyzeBugreportText(
  content: string,
  fileName: string,
  fileSizeBytes: number,
  rules: IoCRule[] = DEFAULT_IOC_RULES,
  isSampleTest = false
): Promise<BugreportSummary> {
  const start = performance.now();
  const lines = content.split(/\r?\n/);
  const compiledRules = rules.map((r) => ({
    rule: r,
    regex: new RegExp(r.patternSource, r.flags),
  }));

  const findingMap = new Map<string, LogFinding>();

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || rawLine.length < 8) continue;

    for (const { rule, regex } of compiledRules) {
      if (regex.test(rawLine)) {
        const indicator = extractIndicator(rawLine);
        const key = `${rule.id}::${indicator}`;
        const existing = findingMap.get(key);
        if (existing) {
          existing.occurrences += 1;
        } else {
          findingMap.set(key, {
            id: `${rule.id}-${i + 1}`,
            ruleId: rule.id,
            category: rule.category,
            severity: rule.severity,
            title: rule.title,
            indicator,
            matchedLine: rawLine.trim().slice(0, 220),
            lineNumber: i + 1,
            occurrences: 1,
            description: rule.description,
            remediation: rule.remediation,
          });
        }
      }
    }
  }

  const findings = Array.from(findingMap.values()).sort((a, b) => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    return order[a.severity] - order[b.severity];
  });

  const severityPoints = { critical: 24, high: 14, medium: 7, low: 3 };
  const rawPoints = findings.reduce((sum, f) => sum + severityPoints[f.severity], 0);
  const riskContribution = Math.min(60, rawPoints);

  return {
    fileName,
    fileSizeBytes,
    totalLinesScanned: lines.length,
    scanDurationMs: Math.max(1, Math.round(performance.now() - start)),
    findings,
    riskContribution,
    scannedAt: new Date().toISOString(),
    isSampleTest,
  };
}

export async function analyzeBugreportFile(
  file: File,
  rules: IoCRule[] = DEFAULT_IOC_RULES
): Promise<BugreportSummary> {
  const text = await file.text();
  return analyzeBugreportText(text, file.name, file.size, rules, false);
}

export const SAMPLE_FORENSIC_LOG = `01-27 14:02:11.104  1024  1089 I PackageInstaller: InitiatingPackageName=com.whatsapp Installing=/storage/emulated/0/Download/Surat_Undangan_Resmi.pdf.apk
01-27 14:03:05.412  1450  1820 W AccessibilityManagerService: Enabled accessibility services: com.system.helper.service/com.system.helper.service.OtpGuardAccessibilityService (BIND_ACCESSIBILITY_SERVICE)
01-27 14:03:18.902  1450  2110 W ActivityManager: Permission android.permission.READ_SMS and RECEIVE_SMS granted to com.system.helper.service
01-27 14:03:22.115  1450  2110 I NotificationManager: enabled_notification_listeners updated: com.system.helper.service/.NotifTrapListener
01-27 14:03:45.008  1450  3012 W WindowManager: TYPE_APPLICATION_OVERLAY (SYSTEM_ALERT_WINDOW) active for package com.system.helper.service
01-27 14:04:12.660  5820  5901 D OkHttpClient: POST https://api.telegram.org/bot719283741:AAH_sample_token_redacted/sendMessage from com.system.helper.service
01-27 14:05:01.219  1450  1490 W NetworkSecurityConfig: Found UserAddedCA in /data/misc/user/0/cacerts-added/c8750f0d.0 (mitmproxy root)
01-27 14:06:30.884   812   812 E Zygote  : Process mediaserver has died with signal 11 (SIGSEGV) - tombstone_04 written`;
