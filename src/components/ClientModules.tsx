import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSearch,
  FileText,
  Globe,
  Image as ImageIcon,
  Link2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BugreportSummary,
  ChecklistStatus,
  ClientAuditPayload,
  ExifAuditResult,
  IoCRule,
  LinkInspectionResult,
  PermissionStateValue,
} from '../types/audit';
import {
  analyzeBugreportFile,
  analyzeBugreportText,
  SAMPLE_FORENSIC_LOG,
} from '../utils/bugreportParser';
import { inspectSuspiciousFile, inspectSuspiciousInput } from '../utils/linkInspector';
import { auditPhotoExif, sanitizePhotoMetadata } from '../utils/exifAuditor';

export type ClientModuleTab = 'telemetry' | 'bugreport' | 'links' | 'exif' | 'checklist';

interface ClientModulesProps {
  payload: ClientAuditPayload;
  iocRules: IoCRule[];
  telemetryLoading: boolean;
  onRefreshTelemetry: () => void;
  onUpdateBugreport: (summary: BugreportSummary | null) => void;
  onAddLinkInspection: (result: LinkInspectionResult) => void;
  onAddExifAudit: (audit: ExifAuditResult) => void;
  onMarkExifSanitized: (id: string) => void;
  onUpdateChecklist: (id: string, status: ChecklistStatus) => void;
}

function permissionBadge(state: PermissionStateValue): { label: string; cls: string } {
  switch (state) {
    case 'granted':
      return { label: 'TERBUKA (Granted)', cls: 'text-amber-300 border-amber-500/40 bg-amber-500/10' };
    case 'denied':
      return { label: 'DITOLAK (Denied)', cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' };
    case 'prompt':
      return { label: 'MINTA IZIN (Prompt)', cls: 'text-slate-300 border-slate-600 bg-slate-800/60' };
    default:
      return { label: 'TIDAK DIDUKUNG', cls: 'text-slate-400 border-slate-700 bg-slate-900/60' };
  }
}

export const ClientModules: React.FC<ClientModulesProps> = ({
  payload,
  iocRules,
  telemetryLoading,
  onRefreshTelemetry,
  onUpdateBugreport,
  onAddLinkInspection,
  onAddExifAudit,
  onMarkExifSanitized,
  onUpdateChecklist,
}) => {
  const [activeTab, setActiveTab] = useState<ClientModuleTab>('telemetry');

  // Bugreport local state
  const [parsingLog, setParsingLog] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  // Link & File Inspector state
  const [linkInput, setLinkInput] = useState('');
  const [inspectingFile, setInspectingFile] = useState(false);

  // EXIF & Sanitizer state
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [latestExifId, setLatestExifId] = useState<string | null>(null);
  const [sanitizedInfo, setSanitizedInfo] = useState<{
    url: string;
    fileName: string;
    verifiedClean: boolean;
  } | null>(null);
  const [exifLoading, setExifLoading] = useState(false);
  const [exifError, setExifError] = useState<string | null>(null);

  const tabs: Array<{ id: ClientModuleTab; label: string; shortLabel: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'telemetry', label: 'Telemetri & Izin', shortLabel: 'Telemetri', icon: Activity },
    { id: 'bugreport', label: 'Analis Log', shortLabel: 'Log', icon: FileSearch },
    { id: 'links', label: 'Tautan & File', shortLabel: 'Tautan', icon: Link2 },
    { id: 'exif', label: 'EXIF & GPS', shortLabel: 'EXIF', icon: Camera },
    { id: 'checklist', label: 'Checklist OPSEC', shortLabel: 'OPSEC', icon: ClipboardCheck },
  ];

  const handleLogFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingLog(true);
    setLogError(null);
    try {
      const summary = await analyzeBugreportFile(file, iocRules);
      onUpdateBugreport(summary);
    } catch (err) {
      setLogError(err instanceof Error ? err.message : 'Gagal memproses file log lokal.');
    } finally {
      setParsingLog(false);
      e.target.value = '';
    }
  };

  const handleRunSampleLog = async () => {
    setParsingLog(true);
    setLogError(null);
    try {
      const summary = await analyzeBugreportText(
        SAMPLE_FORENSIC_LOG,
        'sampel_uji_bugreport.log',
        SAMPLE_FORENSIC_LOG.length,
        iocRules,
        true
      );
      onUpdateBugreport(summary);
    } finally {
      setParsingLog(false);
    }
  };

  const handleInspectUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkInput.trim()) return;
    const res = inspectSuspiciousInput(linkInput);
    onAddLinkInspection(res);
    setLinkInput('');
  };

  const handleInspectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspectingFile(true);
    try {
      const res = await inspectSuspiciousFile(file);
      onAddLinkInspection(res);
    } finally {
      setInspectingFile(false);
      e.target.value = '';
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExifLoading(true);
    setExifError(null);
    setSanitizedInfo(null);
    try {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      const { audit, previewUrl } = await auditPhotoExif(file);
      setSelectedPhotoFile(file);
      setPhotoPreviewUrl(previewUrl);
      setLatestExifId(audit.id);
      onAddExifAudit(audit);
    } catch (err) {
      setExifError(err instanceof Error ? err.message : 'Gagal membaca metadata EXIF gambar.');
    } finally {
      setExifLoading(false);
      e.target.value = '';
    }
  };

  const handleSanitizePhoto = async () => {
    if (!selectedPhotoFile || !latestExifId) return;
    setExifLoading(true);
    setExifError(null);
    try {
      const res = await sanitizePhotoMetadata(selectedPhotoFile);
      setSanitizedInfo({
        url: res.sanitizedUrl,
        fileName: res.sanitizedFileName,
        verifiedClean: res.verifiedClean,
      });
      if (res.verifiedClean) {
        onMarkExifSanitized(latestExifId);
      }
    } catch (err) {
      setExifError(err instanceof Error ? err.message : 'Gagal membersihkan metadata gambar.');
    } finally {
      setExifLoading(false);
    }
  };

  const tel = payload.telemetry;
  const latestExif = payload.exifAudits[0] ?? null;

  return (
    <div className="space-y-4 pb-16 sm:pb-4">
      {/* Desktop / Tablet Segmented Module Selector */}
      <div
        role="tablist"
        aria-label="Modul Audit Client"
        className="hidden sm:grid sm:grid-cols-5 gap-1.5 rounded-xl border border-slate-700/70 bg-[#112240] p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-slate-300 hover:bg-[#0A192F]/70 hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-slate-400'}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile Fixed Bottom Thumb Navigation (<= 15% height cap) */}
      <nav
        aria-label="Navigasi Modul Mobile"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-700/80 bg-[#0A192F]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-[#D4AF37]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-[64px]">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MODULE 1: TELEMETRI & IZIN */}
      {activeTab === 'telemetry' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 pb-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                01. Telemetri Perangkat, Jaringan & Izin Browser
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Data dikumpulkan langsung dari API browser Client dan disinkronkan secara P2P.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshTelemetry}
              disabled={telemetryLoading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${telemetryLoading ? 'animate-spin' : ''}`} />
              <span>{telemetryLoading ? 'Memindai...' : 'Perbarui Telemetri'}</span>
            </button>
          </div>

          {!tel ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Mengumpulkan telemetri perangkat...
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Identitas Perangkat & Jaringan
                </h4>
                <dl className="divide-y divide-slate-800 rounded-lg border border-slate-700/60 bg-[#0A192F]/80 text-xs">
                  <div className="flex justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-slate-400">Model / OS</dt>
                    <dd className="font-mono text-right text-slate-100">
                      {tel.deviceLabel} · {tel.osGuess}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-slate-400">Browser / Platform</dt>
                    <dd className="font-mono text-right text-slate-100">
                      {tel.browserGuess} · {tel.platform}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-slate-400">Layar / DPR</dt>
                    <dd className="font-mono text-right text-slate-100 tabular-nums">
                      {tel.screenResolution} ({tel.devicePixelRatio}x)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-slate-400">Baterai</dt>
                    <dd className="font-mono text-right text-slate-100 tabular-nums">
                      {tel.batteryLevel !== null
                        ? `${tel.batteryLevel}% (${tel.batteryCharging ? 'Mengisi' : 'Baterai'})`
                        : 'Tidak tersedia di browser ini'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 px-3.5 py-2.5">
                    <dt className="text-slate-400">Koneksi & Latensi Ping</dt>
                    <dd className="font-mono text-right text-slate-100 tabular-nums">
                      {tel.networkType} ({tel.effectiveType}) · {tel.pingLatencyMs ?? '-'} ms
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-400">Uji Kebocoran IP WebRTC</dt>
                      <dd
                        className={`font-mono font-semibold ${
                          tel.webrtcLeakDetected ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {tel.webrtcLeakDetected ? 'TERDETEKSI' : 'TERLINDUNGI'}
                      </dd>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{tel.webrtcScanNote}</p>
                  </div>
                </dl>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Audit Izin Sensor & Privasi Browser
                </h4>
                <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/60 bg-[#0A192F]/80">
                  {[
                    { name: 'Kamera', state: tel.permissions.camera },
                    { name: 'Mikrofon', state: tel.permissions.microphone },
                    { name: 'Lokasi GPS', state: tel.permissions.geolocation },
                    { name: 'Pembacaan Clipboard', state: tel.permissions.clipboardRead },
                    { name: 'Notifikasi', state: tel.permissions.notifications },
                  ].map((perm) => {
                    const badge = permissionBadge(perm.state);
                    return (
                      <div key={perm.name} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <span className="font-medium text-slate-200">{perm.name}</span>
                        <span className={`rounded border px-2 py-0.5 font-mono text-[11px] ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Izin berstatus <span className="text-amber-300">TERBUKA</span> menandakan origin browser memiliki akses langsung tanpa konfirmasi ulang. Pastikan hanya izin yang dibutuhkan (mis. kamera saat scan QR) yang dibuka.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODULE 2: ANALIS LOG BUGREPORT */}
      {activeTab === 'bugreport' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700/60 pb-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                02. Analis Log Forensik & Malware Perbankan (100% Lokal)
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                File <span className="font-mono text-slate-200">bugreport.txt</span> atau <span className="font-mono text-slate-200">.log</span> diproses sepenuhnya di memori browser Client. Hanya ringkasan anomali yang dikirim ke Master.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-dashed border-[#D4AF37]/60 bg-[#0A192F]/80 px-4 py-3 text-sm font-medium text-slate-100 hover:bg-[#1E3A8A]/30 transition-colors">
              <Upload className="h-4 w-4 text-[#D4AF37] shrink-0" />
              <span>{parsingLog ? 'Memindai Log Lokal...' : 'Pilih File bugreport.txt / .log'}</span>
              <input
                type="file"
                accept=".txt,.log,.dump,text/plain"
                onChange={handleLogFileChange}
                className="sr-only"
                disabled={parsingLog}
              />
            </label>

            <button
              type="button"
              onClick={handleRunSampleLog}
              disabled={parsingLog}
              className="flex min-h-[56px] items-center justify-center gap-2 rounded-lg border border-slate-600 bg-[#0A192F] px-4 py-3 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <FileText className="h-4 w-4 text-blue-400 shrink-0" />
              <span>Uji Parser dengan Sampel Log Anomali</span>
            </button>
          </div>

          {logError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              {logError}
            </div>
          )}

          {payload.bugreport ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700/70 bg-[#0A192F] p-3.5 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-white">
                    {payload.bugreport.fileName}{' '}
                    {payload.bugreport.isSampleTest && (
                      <span className="text-amber-300">(Sampel Uji Simulasi)</span>
                    )}
                  </div>
                  <div className="font-mono text-slate-400 tabular-nums">
                    {payload.bugreport.totalLinesScanned.toLocaleString('id-ID')} baris dipindai ·{' '}
                    {payload.bugreport.scanDurationMs} ms ·{' '}
                    {payload.bugreport.findings.length} indikator ditemukan
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateBugreport(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {payload.bugreport.findings.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Tidak ditemukan IoC malware perbankan, sideloading APK, User CA asing, atau crash loop pada log ini.</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/70 bg-[#0A192F]/80">
                  {payload.bugreport.findings.map((f) => (
                    <div key={f.id} className="p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{f.title}</span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            f.severity === 'critical'
                              ? 'bg-red-500/20 text-red-300'
                              : f.severity === 'high'
                                ? 'bg-orange-500/20 text-orange-300'
                                : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {f.severity} · {f.occurrences}x
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-300 break-all">
                        Baris {f.lineNumber}: {f.matchedLine}
                      </p>
                      <p className="text-[11px] text-slate-400">{f.remediation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/60 p-6 text-center text-xs text-slate-400">
              Belum ada file log yang dipindai. Pilih file <span className="font-mono text-slate-300">bugreport.txt</span> dari perangkat atau jalankan sampel uji untuk memverifikasi deteksi.
            </div>
          )}
        </div>
      )}

      {/* MODULE 3: INSPEKTOR TAUTAN & FILE */}
      {activeTab === 'links' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-5">
          <div className="border-b border-slate-700/60 pb-4">
            <h3 className="text-base font-semibold text-white">
              03. Inspektor Tautan Mencurigakan & Ekstensi Ganda
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Deteksi typosquatting perbankan/instansi, Punycode (<span className="font-mono">xn--</span>), URL shortener, dan file PDF/JPG palsu berstruktur APK/ZIP.
            </p>
          </div>

          <form onSubmit={handleInspectUrl} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="Tempel URL (mis. https://brimo-verifikasi.xyz/apk) atau nama file..."
              className="flex-1 min-h-[44px] rounded-lg border border-slate-600 bg-[#0A192F] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AF37] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Periksa Tautan
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700/60 bg-[#0A192F]/70 p-3.5">
            <div className="text-xs text-slate-300">
              Atau periksa langsung header biner (<span className="font-mono">Magic Bytes</span>) sebuah file lampiran WA/Telegram:
            </div>
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-600 bg-[#112240] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors">
              <FileSearch className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>{inspectingFile ? 'Memeriksa...' : 'Pilih File Lampiran'}</span>
              <input type="file" onChange={handleInspectFile} className="sr-only" />
            </label>
          </div>

          {payload.linkInspections.length === 0 ? (
            <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/50 p-6 text-center text-xs text-slate-400">
              Belum ada tautan atau file yang diinspeksi. Hasil pemeriksaan langsung tampil di Konsol Master.
            </div>
          ) : (
            <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/70 bg-[#0A192F]/80">
              {payload.linkInspections.map((item) => (
                <div key={item.id} className="p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-white break-all">{item.input}</span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        item.riskLevel === 'critical'
                          ? 'bg-red-500/20 text-red-300'
                          : item.riskLevel === 'high'
                            ? 'bg-orange-500/20 text-orange-300'
                            : item.riskLevel === 'medium'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {item.riskLevel === 'safe' ? 'AMAN' : item.riskLevel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{item.details}</p>
                  {item.magicBytesNote && (
                    <p className="font-mono text-[11px] text-slate-400">{item.magicBytesNote}</p>
                  )}
                  {item.flags.length > 0 && (
                    <ul className="mt-1 space-y-0.5 text-[11px] text-amber-300">
                      {item.flags.map((flag, idx) => (
                        <li key={idx}>• {flag}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODULE 4: AUDITOR EXIF & SANITIZER */}
      {activeTab === 'exif' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-5">
          <div className="border-b border-slate-700/60 pb-4">
            <h3 className="text-base font-semibold text-white">
              04. Auditor Metadata EXIF & Kebocoran Koordinat GPS
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Periksa apakah foto membocorkan lokasi GPS, model ponsel, dan waktu pengambilan, lalu bersihkan sebelum dibagikan.
            </p>
          </div>

          <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-dashed border-[#D4AF37]/60 bg-[#0A192F]/80 px-4 py-3 text-sm font-medium text-white hover:bg-[#1E3A8A]/30 transition-colors">
            <ImageIcon className="h-4 w-4 text-[#D4AF37]" />
            <span>{exifLoading ? 'Menganalisis EXIF...' : 'Pilih Foto (JPEG/JPG/PNG/WebP)'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="sr-only"
              disabled={exifLoading}
            />
          </label>

          {exifError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              {exifError}
            </div>
          )}

          {latestExif && (
            <div className="grid gap-4 lg:grid-cols-2">
              {photoPreviewUrl && (
                <div className="overflow-hidden rounded-lg border border-slate-700/70 bg-[#0A192F] flex items-center justify-center max-h-[280px]">
                  <img
                    src={photoPreviewUrl}
                    alt={`Pratinjau ${latestExif.fileName}`}
                    className="max-h-[280px] w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <div className="space-y-3">
                <dl className="divide-y divide-slate-800 rounded-lg border border-slate-700/60 bg-[#0A192F]/80 text-xs">
                  <div className="flex justify-between gap-2 px-3.5 py-2.5">
                    <dt className="text-slate-400">Nama File & Dimensi</dt>
                    <dd className="font-mono text-right text-slate-100">
                      {latestExif.fileName} · {latestExif.dimensions}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 px-3.5 py-2.5">
                    <dt className="text-slate-400">Perangkat / Kamera</dt>
                    <dd className="font-mono text-right text-slate-100">
                      {[latestExif.cameraMake, latestExif.cameraModel].filter(Boolean).join(' ') || 'Tidak tercatat'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 px-3.5 py-2.5">
                    <dt className="text-slate-400">Waktu Pengambilan</dt>
                    <dd className="font-mono text-right text-slate-100 tabular-nums">
                      {latestExif.dateTimeOriginal || 'Tidak tercatat'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 px-3.5 py-2.5">
                    <dt className="text-slate-400 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-amber-400" />
                      <span>Koordinat GPS</span>
                    </dt>
                    <dd
                      className={`font-mono text-right font-semibold tabular-nums ${
                        latestExif.hasGps ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {latestExif.hasGps
                        ? `${latestExif.latitude}, ${latestExif.longitude}`
                        : 'Tidak ada GPS EXIF'}
                    </dd>
                  </div>
                </dl>

                {selectedPhotoFile && (
                  <button
                    type="button"
                    onClick={handleSanitizePhoto}
                    disabled={exifLoading}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Hapus Metadata (Sanitize Photo)</span>
                  </button>
                )}

                {sanitizedInfo && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                      <ShieldCheck className="h-4 w-4" />
                      <span>
                        {sanitizedInfo.verifiedClean
                          ? 'Terverifikasi Bersih — Seluruh tag EXIF & GPS telah dihapus'
                          : 'Foto berhasil direkonstruksi ulang'}
                      </span>
                    </div>
                    <a
                      href={sanitizedInfo.url}
                      download={sanitizedInfo.fileName}
                      className="inline-flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh Foto Bersih ({sanitizedInfo.fileName})</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODULE 5: CHECKLIST OPSEC AKUN & SESI */}
      {activeTab === 'checklist' && (
        <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-4">
          <div className="border-b border-slate-700/60 pb-4">
            <h3 className="text-base font-semibold text-white">
              05. Checklist Pengamanan Akun & Pembajakan Sesi
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Setiap status yang dipilih langsung tersinkronisasi ke Konsol Auditor Master secara real-time.
            </p>
          </div>

          <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/70 bg-[#0A192F]/80">
            {payload.checklist.map((item) => (
              <div key={item.id} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 max-w-xl">
                  <div className="text-sm font-medium text-white">{item.title}</div>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.instruction}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChecklist(item.id, item.status === 'safe' ? 'unchecked' : 'safe')
                    }
                    className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      item.status === 'safe'
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-[#112240] text-slate-300 hover:border-emerald-500/50'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Aman</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChecklist(item.id, item.status === 'risk' ? 'unchecked' : 'risk')
                    }
                    className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      item.status === 'risk'
                        ? 'border-red-500 bg-red-500/20 text-red-300'
                        : 'border-slate-700 bg-[#112240] text-slate-300 hover:border-red-500/50'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Ada Risiko</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
