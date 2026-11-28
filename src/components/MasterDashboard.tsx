import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Globe,
  Lock,
  Printer,
  Radio,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import type {
  AnomalyMatrixItem,
  ClientAuditPayload,
  MasterCommand,
} from '../types/audit';
import type { PeerConnectionState } from '../hooks/usePeerAudit';
import { evaluateClientRisk } from '../utils/riskScoring';
import { formatIndonesianTimestamp, generateSitrepText } from '../utils/reportGenerator';
import { RiskGauge } from './RiskGauge';

interface MasterDashboardProps {
  isLoopback?: boolean;
  roomCode?: string;
  qrPayload?: string;
  connectionStatus: PeerConnectionState;
  connectionError: string | null;
  connectedClientPeerId: string | null;
  payload: ClientAuditPayload;
  onRegenerateRoom?: () => void;
  onReconnectSignaling?: () => void;
  onSendCommand: (command: MasterCommand) => void;
  onSaveToHistory: (sitrepText: string) => void;
}

type MatrixTab = AnomalyMatrixItem['tab'];

export const MasterDashboard: React.FC<MasterDashboardProps> = ({
  isLoopback = false,
  roomCode = 'LOCAL1',
  qrPayload = 'LOCAL1',
  connectionStatus,
  connectionError,
  connectedClientPeerId,
  payload,
  onRegenerateRoom,
  onReconnectSignaling,
  onSendCommand,
  onSaveToHistory,
}) => {
  const [matrixTab, setMatrixTab] = useState<MatrixTab>('malware_permissions');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSitrep, setCopiedSitrep] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);

  const assessment = useMemo(() => evaluateClientRisk(payload), [payload]);
  const sitrepText = useMemo(
    () => generateSitrepText(payload, assessment),
    [payload, assessment]
  );

  const tabCounts = useMemo(() => {
    const counts: Record<MatrixTab, number> = {
      malware_permissions: 0,
      network_dns_ip: 0,
      logs_certificates: 0,
      opsec_metadata: 0,
    };
    for (const item of assessment.anomalies) {
      counts[item.tab] += 1;
    }
    return counts;
  }, [assessment.anomalies]);

  const activeAnomalies = useMemo(
    () => assessment.anomalies.filter((a) => a.tab === matrixTab),
    [assessment.anomalies, matrixTab]
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopySitrep = async () => {
    try {
      await navigator.clipboard.writeText(sitrepText);
      setCopiedSitrep(true);
      window.setTimeout(() => setCopiedSitrep(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleSaveHistory = () => {
    onSaveToHistory(sitrepText);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleTriggerCommand = (command: MasterCommand, label: string) => {
    onSendCommand(command);
    setCmdFeedback(label);
    window.setTimeout(() => setCmdFeedback(null), 2600);
  };

  const isConnected = isLoopback || connectionStatus === 'connected';
  const tel = payload.telemetry;

  const matrixTabs: Array<{ id: MatrixTab; label: string }> = [
    { id: 'malware_permissions', label: 'Malware Perbankan & Izin Berbahaya' },
    { id: 'network_dns_ip', label: 'Jaringan, DNS & Kebocoran IP' },
    { id: 'logs_certificates', label: 'Log Sistem & Sertifikat Asing' },
    { id: 'opsec_metadata', label: 'OPSEC & Metadata' },
  ];

  return (
    <div className="space-y-6">
      {/* PAIRING & CONNECTION HEADER PANEL */}
      {!isLoopback && (
        <section className="no-print rounded-xl border border-slate-700/70 bg-[#112240] p-5">
          {!isConnected ? (
            <div className="grid gap-6 md:grid-cols-[240px_1fr] items-center">
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-white bg-white p-2 shadow-md mx-auto">
                <QRCodeSVG
                  value={qrPayload}
                  size={208}
                  level="M"
                  includeMargin={true}
                  bgColor="#FFFFFF"
                  fgColor="#000000"
                />
              </div>
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  {connectionStatus === 'waiting' ? (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold tracking-wide text-emerald-300">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>SIGNALING AKTIF • SIAP DIPINDAI</span>
                    </div>
                  ) : connectionStatus === 'initializing' ? (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>MENGHUBUNGKAN SIGNALING PEERJS...</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300">
                      <Radio className="h-3.5 w-3.5" />
                      <span>STATUS SIGNALING TERPUTUS</span>
                    </div>
                  )}
                </div>

                {(connectionStatus === 'disconnected' || connectionStatus === 'error') && onReconnectSignaling && (
                  <div>
                    <button
                      type="button"
                      onClick={onReconnectSignaling}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Hubungkan Ulang Signaling</span>
                    </button>
                  </div>
                )}

                <h2 className="text-xl font-bold text-white">
                  Pindai QR Code dengan Kamera Bawaan HP Target
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Arahkan kamera bawaan smartphone target ke QR Code di atas, lalu ketuk tautan yang muncul (tanpa perlu instal aplikasi).
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-3 rounded-lg border border-[#D4AF37]/50 bg-[#0A192F] px-4 py-2.5">
                    <span className="text-xs text-slate-400">Kode Manual:</span>
                    <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#D4AF37]">
                      {roomCode}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-600 bg-[#0A192F] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedCode ? 'Kode Disalin' : 'Salin Kode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(qrPayload);
                        setCmdFeedback('Tautan langsung Client (?room=' + roomCode + ') disalin.');
                        window.setTimeout(() => setCmdFeedback(null), 2400);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#0A192F] px-4 py-2 text-xs font-medium text-[#D4AF37] hover:bg-[#1E3A8A]/40 transition-colors cursor-pointer"
                  >
                    <Globe className="h-4 w-4" />
                    <span>Salin Tautan QR</span>
                  </button>
                  {onRegenerateRoom && (
                    <button
                      type="button"
                      onClick={onRegenerateRoom}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-600 bg-[#0A192F] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Buat Room Baru</span>
                    </button>
                  )}
                  {onReconnectSignaling && connectionStatus === 'waiting' && (
                    <button
                      type="button"
                      onClick={onReconnectSignaling}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700 bg-[#0A192F] px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Segarkan Signaling</span>
                    </button>
                  )}
                </div>

                {connectionError && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    {connectionError}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    Kanal WebRTC P2P Terhubung · Room <span className="font-mono text-[#D4AF37]">{roomCode}</span>
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    {tel?.deviceLabel || 'Perangkat Client'} · Peer: {connectedClientPeerId || 'Aktif'} · Sinkronisasi terakhir: {formatIndonesianTimestamp(payload.lastUpdated)}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleTriggerCommand(
                      { type: 'REQUEST_TELEMETRY_REFRESH', timestamp: Date.now() },
                      'Perintah refresh telemetri dikirim ke Client.'
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-600 bg-[#0A192F] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-blue-400" />
                  <span>Minta Refresh Telemetri</span>
                </button>
                {!payload.emergencyIsolationActive ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleTriggerCommand(
                        { type: 'TRIGGER_EMERGENCY_ISOLATION', timestamp: Date.now() },
                        'Panduan Isolasi Darurat ditampilkan di layar Client.'
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Kirim Panduan Isolasi Darurat ke Client</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      handleTriggerCommand(
                        { type: 'CLEAR_EMERGENCY_ISOLATION', timestamp: Date.now() },
                        'Status isolasi darurat pada Client dinonaktifkan.'
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Cabut Layar Isolasi Client</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {cmdFeedback && (
            <div className="mt-3 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3.5 py-2 text-xs text-blue-200">
              {cmdFeedback}
            </div>
          )}
        </section>
      )}

      {/* LOOPBACK REMOTE COMMAND BAR */}
      {isLoopback && (
        <section className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/40 bg-[#112240] px-4 py-3">
          <div className="text-xs text-slate-200">
            <span className="font-semibold text-[#D4AF37]">Mode Uji Mandiri (Loopback):</span>{' '}
            Konsol Auditor menerima data langsung dari modul Client di perangkat yang sama.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleTriggerCommand(
                  { type: 'REQUEST_TELEMETRY_REFRESH', timestamp: Date.now() },
                  'Telemetri lokal diperbarui.'
                )
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-600 bg-[#0A192F] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-400" />
              <span>Minta Refresh Telemetri</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleTriggerCommand(
                  { type: 'TRIGGER_EMERGENCY_ISOLATION', timestamp: Date.now() },
                  'Simulasi layar Isolasi Darurat aktif.'
                )
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Uji Layar Isolasi Darurat</span>
            </button>
          </div>
        </section>
      )}

      {/* MAIN AUDITOR GRID: GAUGE + TELEMETRY SUMMARY */}
      <div className="grid gap-6 lg:grid-cols-[340px_1fr] items-start">
        <RiskGauge assessment={assessment} />

        <div className="space-y-6">
          {/* TELEMETRY SNAPSHOT */}
          <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#D4AF37]" />
                <h3 className="text-sm font-semibold text-white">Ringkasan Telemetri Perangkat Target</h3>
              </div>
              <span className="font-mono text-xs text-slate-400">
                ID Sesi: {payload.sessionId}
              </span>
            </div>

            {!tel ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Menunggu paket telemetri pertama dari perangkat Client...
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/80 p-3">
                  <div className="text-[11px] text-slate-400">Perangkat & OS</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-white truncate">
                    {tel.deviceLabel}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-300">
                    {tel.osGuess} · {tel.browserGuess}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/80 p-3">
                  <div className="text-[11px] text-slate-400">Jaringan & Latensi</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-white">
                    {tel.networkType} ({tel.effectiveType})
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                    Ping: {tel.pingLatencyMs ?? '-'} ms · Baterai: {tel.batteryLevel ?? '-'}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/80 p-3">
                  <div className="text-[11px] text-slate-400">Kebocoran WebRTC IP</div>
                  <div
                    className={`mt-1 font-mono text-xs font-semibold ${
                      tel.webrtcLeakDetected ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    {tel.webrtcLeakDetected ? 'Terdeteksi Eksposur IP' : 'Terlindungi'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-300 truncate">
                    {[...tel.webrtcPublicIps, ...tel.webrtcLocalIps].join(', ') || 'Tidak ada IP mentah'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/80 p-3">
                  <div className="text-[11px] text-slate-400">Cakupan Skrining Client</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-white tabular-nums">
                    Log: {payload.bugreport ? `${payload.bugreport.findings.length} temuan` : 'Belum'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                    Tautan: {payload.linkInspections.length} · EXIF: {payload.exifAudits.length}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* MATRIKS RINCIAN ANOMALI (4 TABS) */}
          <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#D4AF37]" />
                <h3 className="text-sm font-semibold text-white">Matriks Rincian Anomali</h3>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Total Temuan: {assessment.anomalies.length}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-700/60 bg-[#0A192F] p-1">
              {matrixTabs.map((tab) => {
                const active = matrixTab === tab.id;
                const count = tabCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMatrixTab(tab.id)}
                    className={`flex-1 min-w-[160px] min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-white'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            {activeAnomalies.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Belum ada anomali terdeteksi pada kategori ini.</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/60 bg-[#0A192F]/80">
                {activeAnomalies.map((item) => (
                  <div key={item.id} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{item.title}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          item.severity === 'critical'
                            ? 'bg-red-500/20 text-red-300'
                            : item.severity === 'high'
                              ? 'bg-orange-500/20 text-orange-300'
                              : item.severity === 'medium'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-blue-500/20 text-blue-300'
                        }`}
                      >
                        {item.severity}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">Sumber: {item.source}</div>
                    <p className="font-mono text-[11px] text-slate-200 break-all">{item.detail}</p>
                    <p className="text-xs text-emerald-300/90">
                      Mitigasi: {item.remediation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* INCIDENT RESPONSE PLAYBOOK + SITREP GENERATOR */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Playbook */}
        <section
          className={`rounded-xl border p-5 space-y-4 ${
            assessment.playbookPath === 'JALUR_B'
              ? 'border-red-500/50 bg-[#112240]'
              : 'border-emerald-500/40 bg-[#112240]'
          }`}
        >
          <div className="flex items-start gap-3 border-b border-slate-700/60 pb-3">
            {assessment.playbookPath === 'JALUR_B' ? (
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            ) : (
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            )}
            <div>
              <div
                className={`text-xs font-semibold ${
                  assessment.playbookPath === 'JALUR_B' ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                REKOMENDASI TINDAK LANJUT OTOMATIS (PLAYBOOK)
              </div>
              <h3 className="text-base font-semibold text-white">{assessment.playbookTitle}</h3>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-300">{assessment.playbookSummary}</p>

          <ol className="space-y-2.5 text-xs text-slate-200">
            {assessment.playbookSteps.map((step, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 rounded-lg border border-slate-700/60 bg-[#0A192F]/80 p-3"
              >
                <span className="font-mono text-xs font-bold text-[#D4AF37] tabular-nums">
                  0{index + 1}.
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* SITREP Generator */}
        <section className="rounded-xl border border-slate-700/70 bg-[#112240] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-[#D4AF37]" />
              <div>
                <h3 className="text-base font-semibold text-white">
                  Generator Laporan Pemeriksaan (SITREP)
                </h3>
                <p className="text-xs text-slate-400">
                  Siap disalin ke WhatsApp/Telegram atau dicetak ke PDF tanpa transmisi server.
                </p>
              </div>
            </div>
          </div>

          <pre className="max-h-[260px] overflow-y-auto rounded-lg border border-slate-700/70 bg-[#0A192F] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap">
            {sitrepText}
          </pre>

          <div className="no-print flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleCopySitrep}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedSitrep ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedSitrep ? 'SITREP Disalin' : 'Salin Ringkasan WhatsApp/Teks'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-600 bg-[#0A192F] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak / Simpan Laporan</span>
            </button>

            <button
              type="button"
              onClick={handleSaveHistory}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-blue-500/50 bg-[#1E3A8A]/50 px-4 py-2 text-xs font-medium text-blue-100 hover:bg-[#1E3A8A] transition-colors whitespace-nowrap cursor-pointer"
            >
              {savedNotice ? <Check className="h-4 w-4 text-emerald-400" /> : <Save className="h-4 w-4" />}
              <span>{savedNotice ? 'Tersimpan' : 'Simpan Riwayat Lokal'}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
