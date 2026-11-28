import React from 'react';
import { ShieldAlert, Plane, Lock, PhoneOff, CheckCircle } from 'lucide-react';

interface EmergencyIsolationOverlayProps {
  visible: boolean;
  onAcknowledge: () => void;
}

export const EmergencyIsolationOverlay: React.FC<EmergencyIsolationOverlayProps> = ({
  visible,
  onAcknowledge,
}) => {
  if (!visible) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="isolation-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0A192F]/95 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-lg rounded-xl border border-red-500/70 bg-[#112240] p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-red-500/30 pb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-red-500/20 text-red-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-red-400">
              INSTRUKSI DARURAT AUDITOR MASTER
            </div>
            <h2 id="isolation-title" className="text-lg font-bold text-white">
              Prosedur Isolasi Perangkat Diaktifkan
            </h2>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-200">
          Auditor DISKOMLEKAU mendeteksi indikasi risiko tinggi atau ancaman aktif pada perangkat ini. Segera laksanakan langkah penahanan berikut untuk mencegah kebocoran data dan pembajakan rekening:
        </p>

        <ol className="mt-4 space-y-3 text-sm text-slate-200">
          <li className="flex items-start gap-3 rounded-lg border border-slate-700/70 bg-[#0A192F] p-3">
            <Plane className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <span className="font-semibold text-white">1. Aktifkan Mode Pesawat Segera</span>
              <p className="mt-0.5 text-xs text-slate-400">
                Putuskan Wi-Fi, Data Seluler, dan Bluetooth untuk menghentikan komunikasi C2 atau pengiriman OTP keluar.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-lg border border-slate-700/70 bg-[#0A192F] p-3">
            <PhoneOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <span className="font-semibold text-white">2. Jangan Buka M-Banking atau Aplikasi Sensitif</span>
              <p className="mt-0.5 text-xs text-slate-400">
                Jangan memasukkan PIN, kata sandi, atau kode OTP di perangkat ini selama status isolasi aktif.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-lg border border-slate-700/70 bg-[#0A192F] p-3">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
            <div>
              <span className="font-semibold text-white">3. Amankan Akun dari Perangkat Lain yang Bersih</span>
              <p className="mt-0.5 text-xs text-slate-400">
                Ganti password email kedinasan, Google, WhatsApp PIN, dan periksa perangkat tertaut dari perangkat bersih sebelum eskalasi ke Tim Forensik Digital.
              </p>
            </div>
          </li>
        </ol>

        <button
          type="button"
          onClick={onAcknowledge}
          className="mt-5 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
        >
          <CheckCircle className="h-4 w-4" />
          <span>Saya Mengerti & Siap Laksanakan Isolasi</span>
        </button>
      </div>
    </div>
  );
};
