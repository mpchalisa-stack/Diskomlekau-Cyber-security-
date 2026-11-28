import type {
  AnomalyMatrixItem,
  ClientAuditPayload,
  RiskAssessment,
  RiskTier,
} from '../types/audit';

export function evaluateClientRisk(payload: ClientAuditPayload): RiskAssessment {
  const anomalies: AnomalyMatrixItem[] = [];

  // 1. Permissions & Sensor Exposure
  let permScore = 0;
  if (payload.telemetry) {
    const { permissions } = payload.telemetry;
    if (permissions.camera === 'granted') {
      permScore += 6;
      anomalies.push({
        id: 'PERM-CAM',
        tab: 'malware_permissions',
        severity: 'medium',
        title: 'Izin Kamera Browser Terbuka (Granted)',
        source: 'Telemetri Izin Browser',
        detail: 'Situs web / sesi browser memiliki akses langsung ke kamera tanpa prompt ulang.',
        remediation: 'Atur ulang izin kamera ke "Tanyakan" pada setelan situs browser jika tidak sedang memindai QR.',
      });
    }
    if (permissions.microphone === 'granted') {
      permScore += 8;
      anomalies.push({
        id: 'PERM-MIC',
        tab: 'malware_permissions',
        severity: 'high',
        title: 'Izin Mikrofon Browser Terbuka (Granted)',
        source: 'Telemetri Izin Browser',
        detail: 'Mikrofon berstatus granted secara permanen di origin browser.',
        remediation: 'Cabut izin mikrofon pada setelan browser untuk mencegah penyadapan audio pasif.',
      });
    }
    if (permissions.geolocation === 'granted') {
      permScore += 8;
      anomalies.push({
        id: 'PERM-GEO',
        tab: 'opsec_metadata',
        severity: 'medium',
        title: 'Izin Lokasi GPS Browser Terbuka (Granted)',
        source: 'Telemetri Izin Browser',
        detail: 'Koordinat lokasi GPS dapat diakses otomatis oleh skrip web.',
        remediation: 'Nonaktifkan akses lokasi permanen pada browser atau gunakan izin sekali pakai.',
      });
    }
    if (permissions.clipboardRead === 'granted') {
      permScore += 10;
      anomalies.push({
        id: 'PERM-CLIP',
        tab: 'malware_permissions',
        severity: 'high',
        title: 'Izin Pembacaan Clipboard Terbuka (Granted)',
        source: 'Telemetri Izin Browser',
        detail: 'Akses baca clipboard terbuka berisiko membocorkan OTP, kata sandi, atau tautan yang disalin.',
        remediation: 'Segera cabut izin clipboard pada setelan privasi browser.',
      });
    }
  }
  permScore = Math.min(25, permScore);

  // 2. Network & WebRTC IP Leak
  let netScore = 0;
  if (payload.telemetry) {
    if (payload.telemetry.webrtcPublicIps.length > 0) {
      netScore += 14;
      anomalies.push({
        id: 'NET-WEBRTC-PUB',
        tab: 'network_dns_ip',
        severity: 'high',
        title: 'Kebocoran IP Publik via WebRTC ICE',
        source: 'Probe WebRTC IP Leak',
        detail: `IP Publik terekspos: ${payload.telemetry.webrtcPublicIps.join(', ')}. Dapat mem-bypass masking VPN standar.`,
        remediation: 'Aktifkan proteksi WebRTC leak di browser/VPN atau matikan kandidat IP non-proxied.',
      });
    }
    if (payload.telemetry.webrtcLocalIps.length > 0) {
      netScore += 6;
      anomalies.push({
        id: 'NET-WEBRTC-LOC',
        tab: 'network_dns_ip',
        severity: 'medium',
        title: 'Eksposur Kandidat Jaringan Lokal WebRTC',
        source: 'Probe WebRTC IP Leak',
        detail: `Kandidat lokal terdeteksi: ${payload.telemetry.webrtcLocalIps.join(', ')}.`,
        remediation: 'Gunakan browser dengan mDNS obfuscation aktif atau nonaktifkan expose local IP via WebRTC.',
      });
    }
  }
  netScore = Math.min(20, netScore);

  // 3. Bugreport / Logcat Findings
  let bugScore = 0;
  if (payload.bugreport) {
    bugScore = payload.bugreport.riskContribution;
    for (const f of payload.bugreport.findings) {
      const tab =
        f.category === 'banking_malware' || f.category === 'sideloading'
          ? 'malware_permissions'
          : f.category === 'mitm_c2' && f.ruleId === 'IOC-MITM-02'
            ? 'network_dns_ip'
            : 'logs_certificates';

      anomalies.push({
        id: `LOG-${f.id}`,
        tab,
        severity: f.severity,
        title: `${f.title} (${f.occurrences}x)`,
        source: `Log: ${payload.bugreport.fileName} · Baris ${f.lineNumber}`,
        detail: `${f.indicator} — ${f.matchedLine}`,
        remediation: f.remediation,
      });
    }
  }

  // 4. Suspicious Links & Double-Extension Files
  let linkScore = 0;
  for (const item of payload.linkInspections) {
    if (item.riskLevel === 'safe') continue;
    const pts = item.riskLevel === 'critical' ? 22 : item.riskLevel === 'high' ? 14 : 7;
    linkScore += pts;
    anomalies.push({
      id: `LNK-${item.id}`,
      tab: item.inputType === 'url' ? 'network_dns_ip' : 'malware_permissions',
      severity: item.riskLevel === 'critical' ? 'critical' : item.riskLevel === 'high' ? 'high' : 'medium',
      title:
        item.inputType === 'url'
          ? 'Tautan Phishing / Homograph Mencurigakan'
          : 'File Ekstensi Ganda / Disguise Biner',
      source: 'Inspektor Tautan & File',
      detail: `${item.input} — ${item.flags.join('; ')}`,
      remediation:
        'Jangan klik tautan atau membuka file tersebut. Hapus pesan pengirim dan blokir nomor/akun terkait.',
    });
  }
  linkScore = Math.min(25, linkScore);

  // 5. EXIF & GPS Leak Audits
  let exifScore = 0;
  for (const exif of payload.exifAudits) {
    if (exif.sanitizedVerified) continue;
    if (exif.hasGps) {
      exifScore += 14;
      anomalies.push({
        id: `EXIF-${exif.id}`,
        tab: 'opsec_metadata',
        severity: 'high',
        title: 'Kebocoran Koordinat GPS pada Foto',
        source: `EXIF Auditor · ${exif.fileName}`,
        detail: `Koordinat (${exif.latitude}, ${exif.longitude}) & perangkat ${exif.cameraModel || 'tidak tercatat'} tertanam di metadata foto.`,
        remediation: 'Gunakan tombol "Hapus Metadata (Sanitize Photo)" sebelum mengirim foto lewat pesan instan.',
      });
    } else if (exif.hasExif && (exif.cameraModel || exif.dateTimeOriginal)) {
      exifScore += 5;
      anomalies.push({
        id: `EXIF-${exif.id}`,
        tab: 'opsec_metadata',
        severity: 'low',
        title: 'Metadata Perangkat & Waktu Foto Masih Tertanam',
        source: `EXIF Auditor · ${exif.fileName}`,
        detail: `Model: ${exif.cameraModel || '-'} · Waktu: ${exif.dateTimeOriginal || '-'}`,
        remediation: 'Sanitasi foto bila akan dibagikan ke pihak eksternal.',
      });
    }
  }
  exifScore = Math.min(18, exifScore);

  // 6. OPSEC Checklist Risks
  let checkScore = 0;
  for (const item of payload.checklist) {
    if (item.status === 'risk') {
      checkScore += 10;
      const tab =
        item.category === 'whatsapp' || item.category === 'google'
          ? 'opsec_metadata'
          : 'malware_permissions';
      anomalies.push({
        id: `CHK-${item.id}`,
        tab,
        severity: item.category === 'unknown_apps' || item.category === 'whatsapp' ? 'high' : 'medium',
        title: `Temuan OPSEC: ${item.title}`,
        source: 'Checklist Pengamanan Akun Client',
        detail: item.instruction,
        remediation: 'Segera putus sesi asing, aktifkan Play Protect, dan cabut aplikasi tidak dikenal.',
      });
    }
  }
  checkScore = Math.min(25, checkScore);

  const totalScore = Math.min(
    100,
    permScore + netScore + bugScore + linkScore + exifScore + checkScore
  );

  let tier: RiskTier = 'AMAN';
  if (totalScore >= 75) tier = 'KRITIS';
  else if (totalScore >= 50) tier = 'RISIKO TINGGI';
  else if (totalScore >= 25) tier = 'WASPADA';

  const hasCriticalFinding = anomalies.some((a) => a.severity === 'critical');
  const useJalurB = totalScore >= 50 || hasCriticalFinding;

  const playbookPath = useJalurB ? 'JALUR_B' : 'JALUR_A';
  const playbookTitle = useJalurB
    ? 'Jalur B — Isolasi Darurat, Amankan Akun dari Perangkat Bersih & Eskalasi Forensik'
    : 'Jalur A — Hardening Mandiri & Pencabutan Izin Berlebih';

  const playbookSummary = useJalurB
    ? 'Terdeteksi indikasi ancaman serius (malware perbankan, penyadapan OTP, sertifikat MITM, C2, atau skor risiko ≥ 50). Jangan lakukan transaksi sensitif di perangkat ini.'
    : 'Tidak ditemukan indikasi kompromi aktif tingkat kritis. Lakukan pengetatan izin aplikasi, sanitasi metadata, dan pemantauan berkala.';

  const playbookSteps = useJalurB
    ? [
        'Aktifkan Mode Pesawat (putus Wi-Fi & data seluler) segera pada perangkat target.',
        'Kirim Panduan Isolasi Darurat ke layar Client agar pengguna tidak membuka m-banking atau memasukkan PIN/OTP.',
        'Gunakan perangkat lain yang dipastikan bersih untuk mengganti kata sandi email kedinasan, Google, WhatsApp PIN, dan mobile banking.',
        'Cabut seluruh perangkat tertaut (WhatsApp Linked Devices) dan keluarkan sesi aktif Google dari perangkat bersih.',
        'Amankan file bugreport.txt asli untuk analisis lanjutan dan eskalasikan insiden ke Tim Forensik Digital DISKOMLEKAU.',
      ]
    : [
        'Cabut izin browser/aplikasi yang tidak relevan (Kamera, Mikrofon, Lokasi, Clipboard).',
        'Pastikan Google Play Protect aktif dan seluruh pembaruan keamanan OS terpasang.',
        'Lakukan sanitasi metadata EXIF sebelum mendistribusikan foto operasional.',
        'Verifikasi ulang WhatsApp Linked Devices serta sesi aktif akun Google secara berkala.',
      ];

  anomalies.sort((a, b) => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    return order[a.severity] - order[b.severity];
  });

  return {
    score: totalScore,
    tier,
    playbookPath,
    playbookTitle,
    playbookSummary,
    playbookSteps,
    breakdown: {
      permissions: permScore,
      networkWebRtc: netScore,
      bugreport: bugScore,
      linksAndFiles: linkScore,
      exifMetadata: exifScore,
      opsecChecklist: checkScore,
    },
    anomalies,
  };
}
