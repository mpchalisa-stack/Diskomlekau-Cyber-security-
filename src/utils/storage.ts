import type { IoCRule, OpsecChecklistItem, SavedAuditSession } from '../types/audit';
import { DEFAULT_IOC_RULES } from './bugreportParser';

const HISTORY_KEY = 'mobile_dcs_audit_history_v1';
const IOC_RULES_KEY = 'mobile_dcs_ioc_rules_v1';

export function createDefaultChecklist(): OpsecChecklistItem[] {
  return [
    {
      id: 'chk-wa-linked',
      category: 'whatsapp',
      title: 'WhatsApp Linked Devices (Perangkat Tertaut)',
      instruction:
        'Buka WhatsApp > Perangkat Tertaut. Pastikan tidak ada sesi WhatsApp Web/Desktop asing yang aktif tanpa sepengetahuan.',
      status: 'unchecked',
      updatedAt: null,
    },
    {
      id: 'chk-google-sessions',
      category: 'google',
      title: 'Sesi Aktif Akun Google / Email Kedinasan',
      instruction:
        'Periksa myaccount.google.com/device-activity. Pastikan hanya perangkat pribadi yang masuk dan 2-Step Verification aktif.',
      status: 'unchecked',
      updatedAt: null,
    },
    {
      id: 'chk-play-protect',
      category: 'play_protect',
      title: 'Status Google Play Protect & Pembaruan Keamanan',
      instruction:
        'Buka Play Store > Play Protect > Pindai. Pastikan pemindaian aplikasi aktif dan tidak dinonaktifkan.',
      status: 'unchecked',
      updatedAt: null,
    },
    {
      id: 'chk-unknown-apps',
      category: 'unknown_apps',
      title: 'Aplikasi Tak Dikenal / Ikon Tersembunyi / Sideload',
      instruction:
        'Periksa Setelan > Aplikasi (Lihat semua aplikasi). Cari aplikasi tanpa nama/ikon, atau izin Aksesibilitas/SMS mencurigakan.',
      status: 'unchecked',
      updatedAt: null,
    },
    {
      id: 'chk-device-lock',
      category: 'device_lock',
      title: 'Kunci Layar Kuat & USB Debugging Nonaktif',
      instruction:
        'Pastikan PIN/Biometrik aktif, Opsi Developer/USB Debugging mati saat operasional, dan tidak ada sertifikat CA pengguna asing.',
      status: 'unchecked',
      updatedAt: null,
    },
  ];
}

export function loadAuditHistory(): SavedAuditSession[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAuditToHistory(session: SavedAuditSession): SavedAuditSession[] {
  const existing = loadAuditHistory().filter((s) => s.id !== session.id);
  const updated = [session, ...existing].slice(0, 30);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}

export function deleteAuditFromHistory(id: string): SavedAuditSession[] {
  const updated = loadAuditHistory().filter((s) => s.id !== id);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function loadOfflineIoCRules(): IoCRule[] {
  try {
    const raw = localStorage.getItem(IOC_RULES_KEY);
    if (!raw) {
      localStorage.setItem(IOC_RULES_KEY, JSON.stringify(DEFAULT_IOC_RULES));
      return DEFAULT_IOC_RULES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_IOC_RULES;
  } catch {
    return DEFAULT_IOC_RULES;
  }
}
