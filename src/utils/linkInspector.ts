import type { LinkInspectionResult } from '../types/audit';

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  's.id',
  'cutt.ly',
  'rb.gy',
  't.co',
  'goo.gl',
  'is.gd',
  'shorturl.at',
  'lynk.id',
  'linktr.ee',
  'ow.ly',
  'tiny.cc',
  'gg.gg',
]);

const SUSPICIOUS_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'loan',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'work',
  'zip',
  'mov',
  'pw',
  'buzz',
]);

const PROTECTED_BRANDS: Array<{ keyword: string; officialDomains: string[] }> = [
  { keyword: 'bri', officialDomains: ['bri.co.id', 'ib.bri.co.id'] },
  { keyword: 'brimo', officialDomains: ['bri.co.id'] },
  { keyword: 'bca', officialDomains: ['bca.co.id', 'klikbca.com'] },
  { keyword: 'klikbca', officialDomains: ['klikbca.com'] },
  { keyword: 'mandiri', officialDomains: ['bankmandiri.co.id', 'livin.bankmandiri.co.id'] },
  { keyword: 'livin', officialDomains: ['bankmandiri.co.id'] },
  { keyword: 'bni', officialDomains: ['bni.co.id'] },
  { keyword: 'bsi', officialDomains: ['bankbsi.co.id'] },
  { keyword: 'dana', officialDomains: ['dana.id'] },
  { keyword: 'ovo', officialDomains: ['ovo.id'] },
  { keyword: 'gopay', officialDomains: ['gopay.co.id', 'gojek.com'] },
  { keyword: 'whatsapp', officialDomains: ['whatsapp.com', 'wa.me'] },
  { keyword: 'telegram', officialDomains: ['telegram.org', 't.me'] },
  { keyword: 'tni', officialDomains: ['tni.mil.id', 'tni-au.mil.id', 'tni-ad.mil.id', 'tnial.mil.id'] },
  { keyword: 'kemhan', officialDomains: ['kemhan.go.id'] },
  { keyword: 'kominfo', officialDomains: ['kominfo.go.id', 'komdigi.go.id'] },
];

export function inspectSuspiciousInput(rawInput: string): LinkInspectionResult {
  const input = rawInput.trim();
  const flags: string[] = [];
  let riskScore = 0;

  // Check Unicode RTL override spoofing
  if (/[\u202E\u202D\u200E\u200F]/.test(input)) {
    flags.push('Karakter tersembunyi Unicode RTL Override (spoofing ekstensi file)');
    riskScore += 50;
  }

  // Check double extension pattern
  const doubleExtMatch = input.match(
    /\.(pdf|jpg|jpeg|png|doc|docx|xls|xlsx|ppt|mp4|zip)\.(apk|exe|bat|cmd|scr|vbs|js|msi|jar)(?:$|[?#\s])/i
  );
  if (doubleExtMatch) {
    flags.push(`Ekstensi ganda berbahaya (.${doubleExtMatch[1]}.${doubleExtMatch[2]})`);
    riskScore += 60;
  } else if (/\.(apk|exe|scr|bat|vbs)(?:$|[?#\s])/i.test(input)) {
    flags.push('Tautan atau file merujuk langsung ke paket eksekusi / APK');
    riskScore += 45;
  }

  // Try parsing as URL
  let parsedUrl: URL | null = null;
  const candidateUrl = /^https?:\/\//i.test(input)
    ? input
    : /^[a-z0-9.-]+\.[a-z]{2,}(?:\/|$)/i.test(input)
      ? `https://${input}`
      : null;

  if (candidateUrl) {
    try {
      parsedUrl = new URL(candidateUrl);
    } catch {
      parsedUrl = null;
    }
  }

  if (parsedUrl) {
    const hostname = parsedUrl.hostname.toLowerCase();

    if (parsedUrl.protocol === 'http:') {
      flags.push('Protokol HTTP tidak terenkripsi (rentan intersepsi MITM)');
      riskScore += 15;
    }

    if (hostname.includes('xn--')) {
      flags.push('Domain Punycode / IDN Homograph (xn--) yang dapat menyamarkan huruf palsu');
      riskScore += 45;
    }

    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
      flags.push('URL menggunakan alamat IP mentah tanpa domain terverifikasi');
      riskScore += 40;
    }

    if (URL_SHORTENERS.has(hostname)) {
      flags.push(`URL Shortener (${hostname}) menyembunyikan alamat tujuan asli`);
      riskScore += 25;
    }

    const tld = hostname.split('.').pop() || '';
    if (SUSPICIOUS_TLDS.has(tld)) {
      flags.push(`TLD berisiko tinggi (.${tld}) sering dipakai kampanye phishing/C2`);
      riskScore += 25;
    }

    // Typosquatting & brand impersonation check
    for (const brand of PROTECTED_BRANDS) {
      const isOfficial = brand.officialDomains.some(
        (d) => hostname === d || hostname.endsWith(`.${d}`)
      );
      if (!isOfficial && hostname.includes(brand.keyword)) {
        flags.push(
          `Indikasi Typosquatting / Peniruan merek "${brand.keyword.toUpperCase()}" di luar domain resmi`
        );
        riskScore += 45;
        break;
      }
    }

    // Non-ASCII characters in domain
    if (/[^\x00-\x7F]/.test(hostname)) {
      flags.push('Mengandung karakter non-ASCII pada nama domain (potensi serangan homograph)');
      riskScore += 40;
    }

    // Excessive subdomains or deceptive path keywords
    if (hostname.split('.').length >= 5) {
      flags.push('Struktur subdomain terlalu dalam (indikasi domain penyamaran)');
      riskScore += 15;
    }
    if (/(?:verifikasi|blokir|hadiah|undangan|tilang|resi|update-apk|login-ulang)/i.test(parsedUrl.pathname + parsedUrl.search)) {
      flags.push('Kata kunci rekayasa sosial terdeteksi pada jalur URL');
      riskScore += 20;
    }
  }

  let riskLevel: LinkInspectionResult['riskLevel'] = 'safe';
  if (riskScore >= 55) riskLevel = 'critical';
  else if (riskScore >= 35) riskLevel = 'high';
  else if (riskScore >= 15) riskLevel = 'medium';

  const details =
    flags.length > 0
      ? `Ditemukan ${flags.length} indikator anomali pada masukan yang diperiksa.`
      : 'Tidak ditemukan pola typosquatting, punycode, URL shortener, atau ekstensi ganda berbahaya.';

  return {
    id: `LNK-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    input,
    inputType: parsedUrl ? 'url' : 'file',
    riskLevel,
    flags,
    details,
    inspectedAt: new Date().toISOString(),
  };
}

export async function inspectSuspiciousFile(file: File): Promise<LinkInspectionResult> {
  const base = inspectSuspiciousInput(file.name);
  const flags = [...base.flags];
  let magicBytesNote = 'Header biner sesuai ekstensi.';
  let riskLevel = base.riskLevel;

  try {
    const slice = await file.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(slice);
    const hex = Array.from(bytes.slice(0, 4))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');

    const isZipOrApkMagic = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    const isPeExeMagic = bytes[0] === 0x4d && bytes[1] === 0x5a; // MZ
    const isElfMagic = bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46;

    const lower = file.name.toLowerCase();
    if (isZipOrApkMagic && /\.(pdf|jpg|jpeg|png|mp4)$/i.test(lower)) {
      flags.push('Header biner PKZIP/APK (50 4B 03 04) menyamar dengan ekstensi dokumen/gambar!');
      magicBytesNote = `Anomali Magic Bytes (${hex}): struktur arsip/APK tersamar.`;
      riskLevel = 'critical';
    } else if (isPeExeMagic && !/\.exe$/i.test(lower)) {
      flags.push('Header eksekusi Windows PE/MZ (4D 5A) menyamar sebagai non-executable!');
      magicBytesNote = `Anomali Magic Bytes (${hex}): file executable tersamar.`;
      riskLevel = 'critical';
    } else if (isElfMagic) {
      flags.push('Header biner Linux/Android ELF terdeteksi.');
      magicBytesNote = `Header ELF (${hex}).`;
      if (riskLevel === 'safe') riskLevel = 'high';
    } else {
      magicBytesNote = `Signature awal file: ${hex || 'Kosong'}`;
    }
  } catch {
    magicBytesNote = 'Gagal membaca header biner file.';
  }

  return {
    ...base,
    inputType: 'file',
    riskLevel,
    flags,
    magicBytesNote,
    details:
      flags.length > 0
        ? `File "${file.name}" memicu ${flags.length} peringatan forensik.`
        : `File "${file.name}" tidak menunjukkan pola ekstensi ganda atau penyamaran biner.`,
  };
}
