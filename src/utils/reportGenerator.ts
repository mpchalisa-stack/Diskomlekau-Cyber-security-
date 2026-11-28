import type { ClientAuditPayload, RiskAssessment } from '../types/audit';

export function formatIndonesianTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function generateSitrepText(
  payload: ClientAuditPayload,
  assessment: RiskAssessment
): string {
  const nowStr = formatIndonesianTimestamp(new Date().toISOString());
  const tel = payload.telemetry;

  const lines: string[] = [
    '*LAPORAN PEMERIKSAAN KEAMANAN PERANGKAT (SITREP)*',
    '*Mobile DCS — DISKOMLEKAU CYBER-SHIELD*',
    '========================================',
    `Waktu Laporan : ${nowStr}`,
    `ID Sesi Audit : ${payload.sessionId}`,
    `Perangkat     : ${tel?.deviceLabel || 'Belum tersedia'} (${tel?.osGuess || '-'})`,
    `Browser       : ${tel?.browserGuess || '-'} | Layar: ${tel?.screenResolution || '-'}`,
    `Jaringan      : ${tel?.networkType || '-'} (${tel?.effectiveType || '-'}) | Ping: ${tel?.pingLatencyMs ?? '-'} ms`,
    `Kebocoran WebRTC IP : ${tel?.webrtcLeakDetected ? `YA (${[...tel.webrtcPublicIps, ...tel.webrtcLocalIps].join(', ')})` : 'Tidak terdeteksi'}`,
    '----------------------------------------',
    `SKOR RISIKO   : ${assessment.score}/100 [${assessment.tier}]`,
    `JALUR MITIGASI: ${assessment.playbookTitle}`,
    '----------------------------------------',
  ];

  if (payload.bugreport) {
    lines.push(
      `Audit Log     : ${payload.bugreport.fileName} (${payload.bugreport.totalLinesScanned.toLocaleString('id-ID')} baris, ${payload.bugreport.findings.length} temuan)`
    );
  } else {
    lines.push('Audit Log     : Belum dilakukan pemindaian bugreport/logcat');
  }

  lines.push(`Inspeksi Tautan/File : ${payload.linkInspections.length} item diperiksa`);
  lines.push(`Audit EXIF Foto      : ${payload.exifAudits.length} foto diperiksa`);
  lines.push('');
  lines.push('*RINCIAN TEMUAN ANOMALI:*');

  if (assessment.anomalies.length === 0) {
    lines.push('- Tidak ditemukan anomali signifikan pada modul yang telah diperiksa.');
  } else {
    assessment.anomalies.slice(0, 12).forEach((a, idx) => {
      lines.push(`${idx + 1}. [${a.severity.toUpperCase()}] ${a.title}`);
      lines.push(`   Sumber : ${a.source}`);
      lines.push(`   Detail : ${a.detail}`);
    });
    if (assessment.anomalies.length > 12) {
      lines.push(`... serta ${assessment.anomalies.length - 12} temuan tambahan lainnya.`);
    }
  }

  lines.push('');
  lines.push('*REKOMENDASI TINDAK LANJUT:*');
  assessment.playbookSteps.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${step}`);
  });
  lines.push('========================================');
  lines.push('Dokumen dihasilkan lokal tanpa transmisi cloud (Zero-Cloud P2P).');

  return lines.join('\n');
}
