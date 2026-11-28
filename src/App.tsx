import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  History,
  Laptop,
  MonitorCheck,
  QrCode,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import type {
  AppMode,
  BugreportSummary,
  ChecklistStatus,
  ClientAuditPayload,
  ExifAuditResult,
  IoCRule,
  LinkInspectionResult,
  MasterCommand,
  SavedAuditSession,
} from './types/audit';
import { collectDeviceTelemetry } from './utils/telemetry';
import {
  createDefaultChecklist,
  deleteAuditFromHistory,
  loadAuditHistory,
  loadOfflineIoCRules,
  saveAuditToHistory,
} from './utils/storage';
import { evaluateClientRisk } from './utils/riskScoring';
import { extractRoomCode, useClientPeer, useMasterPeer } from './hooks/usePeerAudit';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QRScannerModal } from './components/QRScannerModal';
import { ClientModules } from './components/ClientModules';
import { MasterDashboard } from './components/MasterDashboard';
import { EmergencyIsolationOverlay } from './components/EmergencyIsolationOverlay';
import { HistoryAndRulesModal } from './components/HistoryAndRulesModal';

function createInitialPayload(sessionId?: string): ClientAuditPayload {
  return {
    sessionId: sessionId || `DCS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    clientPeerId: '',
    telemetry: null,
    bugreport: null,
    linkInspections: [],
    exifAudits: [],
    checklist: createDefaultChecklist(),
    emergencyIsolationActive: false,
    lastUpdated: new Date().toISOString(),
  };
}

export default function App() {
  const [directUrlJoin, setDirectUrlJoin] = useState<boolean>(false);
  const [mode, setMode] = useState<AppMode>('launcher');
  const [loopbackPane, setLoopbackPane] = useState<'client' | 'master'>('client');

  const [auditHistory, setAuditHistory] = useState<SavedAuditSession[]>(() => loadAuditHistory());
  const [iocRules] = useState<IoCRule[]>(() => loadOfflineIoCRules());

  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'history' | 'rules'>('history');

  // Client & Loopback state
  const [clientPayload, setClientPayload] = useState<ClientAuditPayload>(() => createInitialPayload());
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [isolationModalDismissed, setIsolationModalDismissed] = useState(false);

  // Master received state
  const [masterPayload, setMasterPayload] = useState<ClientAuditPayload>(() => createInitialPayload('WAIT-P2P'));

  // Client pairing UI state
  const [manualCode, setManualCode] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Register Service Worker safely and force immediate update check to prevent stale Vercel bundle blank screens
  useEffect(() => {
    try {
      const updateSW = registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            registration.update().catch(() => {});
          }
        },
        onNeedRefresh() {
          updateSW(true).catch(() => {});
        },
      });
    } catch {
      // ignore in non-SW environments
    }
  }, []);

  const refreshClientTelemetry = useCallback(async () => {
    setTelemetryLoading(true);
    try {
      const tel = await collectDeviceTelemetry();
      setClientPayload((prev) => ({
        ...prev,
        telemetry: tel,
        lastUpdated: new Date().toISOString(),
      }));
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  // Master PeerJS hook
  const masterPeer = useMasterPeer(
    useCallback((incoming: ClientAuditPayload) => {
      setMasterPayload(incoming);
    }, [])
  );

  // Client PeerJS hook
  const handleMasterCommandOnClient = useCallback(
    (cmd: MasterCommand) => {
      if (cmd.type === 'REQUEST_TELEMETRY_REFRESH') {
        refreshClientTelemetry();
      } else if (cmd.type === 'TRIGGER_EMERGENCY_ISOLATION') {
        setIsolationModalDismissed(false);
        setClientPayload((prev) => ({
          ...prev,
          emergencyIsolationActive: true,
          lastUpdated: new Date().toISOString(),
        }));
      } else if (cmd.type === 'CLEAR_EMERGENCY_ISOLATION') {
        setClientPayload((prev) => ({
          ...prev,
          emergencyIsolationActive: false,
          lastUpdated: new Date().toISOString(),
        }));
      }
    },
    [refreshClientTelemetry]
  );

  // Client PeerJS hook
  const clientPeer = useClientPeer(handleMasterCommandOnClient);
  const autoJoinedRef = useRef(false);

  // Auto-Join via URL ?room=KODE safely inside useEffect
  useEffect(() => {
    if (autoJoinedRef.current) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        const code = extractRoomCode(roomParam);
        if (code.length === 6) {
          autoJoinedRef.current = true;
          setClientPayload(createInitialPayload(`DCS-${code}`));
          setIsolationModalDismissed(false);
          setManualCode(code);
          setDirectUrlJoin(true);
          setMode('client');
          clientPeer.connectToMaster(code);
        }
      }
    } catch {
      // ignore malformed URL query strings
    }
  }, [clientPeer]);

  // Automatically collect telemetry when entering Client or Loopback mode, and sync when connected
  useEffect(() => {
    if (mode === 'client' || mode === 'loopback') {
      refreshClientTelemetry();
    }
  }, [mode, refreshClientTelemetry]);

  // Sync clientPayload over PeerJS DataChannel whenever it updates while connected
  useEffect(() => {
    if (mode === 'client' && clientPeer.status === 'connected') {
      clientPeer.syncPayload({
        ...clientPayload,
        clientPeerId: clientPeer.clientPeerId,
      });
    }
  }, [mode, clientPeer.status, clientPeer.clientPeerId, clientPeer.syncPayload, clientPayload]);

  const enterMasterMode = () => {
    clientPeer.disconnect();
    setDirectUrlJoin(false);
    setMasterPayload(createInitialPayload(`DCS-${masterPeer.roomCode}`));
    setMode('master');
    masterPeer.startHost();
  };

  const enterClientMode = () => {
    masterPeer.cleanup();
    setDirectUrlJoin(false);
    setClientPayload(createInitialPayload());
    setIsolationModalDismissed(false);
    setMode('client');
  };

  const enterLoopbackMode = () => {
    masterPeer.cleanup();
    clientPeer.disconnect();
    setDirectUrlJoin(false);
    setClientPayload(createInitialPayload('DCS-LOOPBACK'));
    setIsolationModalDismissed(false);
    setLoopbackPane('client');
    setMode('loopback');
  };

  const exitToLauncher = () => {
    masterPeer.cleanup();
    clientPeer.disconnect();
    setDirectUrlJoin(false);
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setMode('launcher');
  };

  const handleUpdateBugreport = useCallback((summary: BugreportSummary | null) => {
    setClientPayload((prev) => ({
      ...prev,
      bugreport: summary,
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const handleAddLinkInspection = useCallback((result: LinkInspectionResult) => {
    setClientPayload((prev) => ({
      ...prev,
      linkInspections: [result, ...prev.linkInspections].slice(0, 20),
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const handleAddExifAudit = useCallback((audit: ExifAuditResult) => {
    setClientPayload((prev) => ({
      ...prev,
      exifAudits: [audit, ...prev.exifAudits].slice(0, 10),
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const handleMarkExifSanitized = useCallback((id: string) => {
    setClientPayload((prev) => ({
      ...prev,
      exifAudits: prev.exifAudits.map((item) =>
        item.id === id ? { ...item, sanitizedVerified: true, riskScore: 0 } : item
      ),
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const handleUpdateChecklist = useCallback((id: string, status: ChecklistStatus) => {
    setClientPayload((prev) => ({
      ...prev,
      checklist: prev.checklist.map((item) =>
        item.id === id ? { ...item, status, updatedAt: new Date().toISOString() } : item
      ),
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const handleSaveAuditHistory = (payloadToSave: ClientAuditPayload, sitrepText: string, sourceMode: 'master' | 'loopback') => {
    const assessment = evaluateClientRisk(payloadToSave);
    const session: SavedAuditSession = {
      id: `${payloadToSave.sessionId}-${Date.now()}`,
      savedAt: new Date().toISOString(),
      mode: sourceMode,
      deviceLabel: payloadToSave.telemetry?.deviceLabel || 'Perangkat Target',
      osGuess: payloadToSave.telemetry?.osGuess || '-',
      riskScore: assessment.score,
      riskTier: assessment.tier,
      playbookPath: assessment.playbookPath,
      anomalyCount: assessment.anomalies.length,
      payload: payloadToSave,
      sitrepText,
    };
    setAuditHistory(saveAuditToHistory(session));
  };

  const handleDeleteHistory = (id: string) => {
    setAuditHistory(deleteAuditFromHistory(id));
  };

  const openModal = (tab: 'history' | 'rules') => {
    setModalInitialTab(tab);
    setModalOpen(true);
  };

  const handleClientConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = extractRoomCode(manualCode);
    setManualCode(cleanCode);
    clientPeer.connectToMaster(cleanCode);
  };

  const handleQrScanSuccess = useCallback(
    (decoded: string) => {
      const code = extractRoomCode(decoded);
      setScannerOpen(false);
      setManualCode(code);
      if (code.length === 6) {
        clientPeer.connectToMaster(code);
      }
    },
    [clientPeer]
  );

  return (
    <div className="min-h-screen bg-[#0A192F] text-slate-100 flex flex-col">
      {/* HEADER UTAMA: KIRI ATAS (TNI AU) - TENGAH (-DCS-) - KANAN ATAS (KORPS ELEKTRONIKA) */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-800 bg-[#0A192F]/95 backdrop-blur-md">
        <div className="mx-auto grid max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-3 sm:px-6">
          {/* Kiri Atas: Logo TNI AU */}
          <button
            type="button"
            onClick={exitToLauncher}
            className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full overflow-hidden shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            title="Kembali ke Halaman Utama DCS"
            aria-label="Logo TNI AU Swa Bhuwana Paksa"
          >
            <img
              src="/assets/aistudio/1792503945296_954409ac_954409ac.jpg"
              alt="Logo TNI AU Swa Bhuwana Paksa"
              className="h-full w-full rounded-full object-cover mix-blend-screen"
              referrerPolicy="no-referrer"
            />
          </button>

          {/* Tengah Atas: -DCS- & Diskomlekau Cyber-shield */}
          <div className="flex flex-col items-center justify-center text-center min-w-0 px-2">
            <span className="font-display text-xl sm:text-3xl font-bold tracking-[0.18em] text-[#D4AF37] leading-none">
              -DCS-
            </span>
            <span className="mt-1 text-xs sm:text-sm font-medium tracking-wide text-slate-200 truncate max-w-full">
              Diskomlekau Cyber-shield
            </span>
          </div>

          {/* Kanan Atas: Logo Petir Korps Elektronika */}
          <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full overflow-hidden shrink-0">
            <img
              src="/logo-elektronika.png"
              alt="Logo Korps Elektronika TNI AU"
              className="h-full w-full rounded-full object-cover mix-blend-screen"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      </header>

      {/* SUB-BAR KONTROL NAVIGASI & AKSI */}
      <div className="no-print border-b border-slate-800/80 bg-[#112240]/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-4 text-xs font-medium text-slate-300">
            <button
              type="button"
              onClick={() => openModal('history')}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Riwayat Audit ({auditHistory.length})</span>
            </button>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openModal('rules')}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Aturan IoC ({iocRules.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            {mode !== 'launcher' && (
              <button
                type="button"
                onClick={exitToLauncher}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A192F] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Ganti Mode</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* MAIN CONTENT VIEWPORT */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {/* LAUNCHER: DUAL-MODE SELECTION */}
        {mode === 'launcher' && (
          <div className="space-y-8">
            <section className="flex flex-col items-center text-center sm:flex-row sm:items-center sm:text-left gap-6 rounded-xl border border-slate-700/70 bg-[#112240]/80 p-6">
              <div className="flex h-36 w-36 sm:h-40 sm:w-40 shrink-0 items-center justify-center rounded-2xl border border-[#D4AF37]/30 bg-[#07080A] p-2 shadow-lg">
                <img
                  src="/dcs-badge.png"
                  alt="Emblem Resmi -DCS- Diskomlekau Cyber-shield"
                  className="h-full w-full object-contain rounded-xl"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="max-w-3xl space-y-2.5">
                <div className="text-xs font-semibold tracking-wider text-[#D4AF37]">
                  BADGE RESMI OPERASIONAL · ZERO-CLOUD P2P FORENSIC SCREENER
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                  Skrining Anomali Perangkat & Audit Forensik P2P Tanpa Cloud
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Pilih peran perangkat pada sesi pemeriksaan lapangan. Seluruh analisis log <span className="font-mono text-slate-100">bugreport.txt</span>, inspeksi tautan, dan pembersihan metadata EXIF foto berjalan lokal di memori perangkat dan ditransmisikan langsung melalui kanal WebRTC terenkripsi Peer-to-Peer.
                </p>
              </div>
            </section>

            {/* Primary Dual-Mode Cards */}
            <section className="grid gap-5 md:grid-cols-2 items-stretch">
              {/* MODE MASTER */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-700/80 bg-[#112240] p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#0A192F] text-[#D4AF37]">
                      <MonitorCheck className="h-6 w-6" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#D4AF37]">
                      PERAN AUDITOR
                    </span>
                  </div>

                  <div>
                    <h2 className="font-display text-xl font-bold text-white">
                      Mode Master (Auditor / Komandan Pemeriksa)
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                      Dioperasikan pada tablet, laptop, atau PC pemeriksa. Menghasilkan Room ID 6 karakter dan QR Code Pairing untuk menerima telemetri, matriks anomali, skor risiko, serta menerbitkan SITREP.
                    </p>
                  </div>

                  <ul className="space-y-2 border-t border-slate-700/60 pt-4 text-xs text-slate-300">
                    <li>• Dashboard Gauge Skor Risiko (0–100) real-time</li>
                    <li>• Perintah jarak jauh Refresh Telemetri & Isolasi Darurat</li>
                    <li>• Playbook mitigasi Jalur A / Jalur B & Generator SITREP</li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={enterMasterMode}
                  className="mt-6 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors cursor-pointer"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Buka Konsol Master</span>
                </button>
              </div>

              {/* MODE CLIENT */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-700/80 bg-[#112240] p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-blue-500/40 bg-[#0A192F] text-blue-400">
                      <Smartphone className="h-6 w-6" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-blue-300">
                      PERANGKAT TARGET
                    </span>
                  </div>

                  <div>
                    <h2 className="font-display text-xl font-bold text-white">
                      Mode Client (Perangkat Diperiksa)
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                      Dioperasikan pada smartphone yang diaudit. Pindai QR Code dari Konsol Master via kamera belakang atau masukkan kode manual 6 karakter untuk menjalankan 5 modul skrining lokal.
                    </p>
                  </div>

                  <ul className="space-y-2 border-t border-slate-700/60 pt-4 text-xs text-slate-300">
                    <li>• Telemetri perangkat, izin sensor & uji kebocoran WebRTC IP</li>
                    <li>• Parser lokal bugreport.txt, inspektor tautan & sanitasi EXIF</li>
                    <li>• Checklist pengamanan akun WhatsApp, Google & Play Protect</li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={enterClientMode}
                  className="mt-6 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  <Wifi className="h-4 w-4" />
                  <span>Hubungkan Sebagai Client</span>
                </button>
              </div>
            </section>

            {/* LOOPBACK TEST MODE + OFFLINE CAPABILITY STRIP */}
            <section className="rounded-xl border border-slate-700/70 bg-[#112240]/90 p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3.5 max-w-2xl">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#0A192F] text-[#D4AF37]">
                  <Laptop className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Mode Uji Mandiri (Loopback Test — 1 Perangkat)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">
                    Uji seluruh parser log <span className="font-mono">bugreport.txt</span>, inspektor tautan, auditor EXIF & sanitizer, serta Konsol Auditor Master langsung di satu perangkat tanpa koneksi perangkat kedua.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={enterLoopbackMode}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/60 bg-[#0A192F] px-5 py-2.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E3A8A]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Jalankan Uji Mandiri</span>
              </button>
            </section>
          </div>
        )}

        {/* MODE MASTER */}
        {mode === 'master' && (
          <MasterDashboard
            roomCode={masterPeer.roomCode}
            qrPayload={masterPeer.qrPayload}
            connectionStatus={masterPeer.status}
            connectionError={masterPeer.errorMessage}
            connectedClientPeerId={masterPeer.connectedClientPeerId}
            payload={masterPayload}
            onRegenerateRoom={masterPeer.regenerateRoom}
            onReconnectSignaling={masterPeer.reconnectSignaling}
            onSendCommand={masterPeer.sendCommand}
            onSaveToHistory={(sitrep) => handleSaveAuditHistory(masterPayload, sitrep, 'master')}
          />
        )}

        {/* MODE CLIENT */}
        {mode === 'client' && (
          <div className="space-y-6">
            {!directUrlJoin && clientPeer.status !== 'connected' ? (
              <section className="mx-auto max-w-lg rounded-xl border border-slate-700/80 bg-[#112240] p-6 space-y-5">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#D4AF37]">
                    PAIRING KANAL P2P TERENKRIPSI
                  </div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Sambungkan ke Konsol Master
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Pindai QR Code pada layar Auditor Master atau masukkan 6 karakter Room ID secara manual.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2.5 rounded-lg bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors cursor-pointer"
                >
                  <QrCode className="h-5 w-5" />
                  <span>Scan QR Code (Kamera Belakang)</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-700" />
                  <span className="mx-3 text-[11px] text-slate-400">atau masukkan kode manual</span>
                  <div className="flex-grow border-t border-slate-700" />
                </div>

                <form onSubmit={handleClientConnectSubmit} className="flex gap-2.5">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.length > 6) {
                        setManualCode(extractRoomCode(val));
                      } else {
                        setManualCode(val.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                      }
                    }}
                    placeholder="KODE 6 KARAKTER"
                    className="flex-1 min-h-[46px] rounded-lg border border-slate-600 bg-[#0A192F] px-4 py-2 text-center font-mono text-lg font-bold tracking-[0.2em] text-white placeholder:text-xs placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500 focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={clientPeer.status === 'connecting' || extractRoomCode(manualCode).length < 6}
                    className="min-h-[46px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {clientPeer.status === 'connecting' ? 'Menyambung...' : 'Hubungkan'}
                  </button>
                </form>

                {clientPeer.errorMessage && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                    {clientPeer.errorMessage}
                  </div>
                )}
              </section>
            ) : (
              <div className="space-y-4">
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                    clientPeer.status === 'connected'
                      ? 'border-emerald-500/50 bg-[#112240]'
                      : clientPeer.status === 'connecting'
                        ? 'border-amber-500/40 bg-[#112240]'
                        : 'border-red-500/40 bg-[#112240]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {clientPeer.status === 'connected' ? (
                      <>
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                        <span className="text-xs sm:text-sm font-bold tracking-wide text-emerald-300">
                          TERHUBUNG KE AUDITOR MASTER (SESI: {clientPeer.targetCode || manualCode})
                        </span>
                      </>
                    ) : clientPeer.status === 'connecting' ? (
                      <>
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
                        <span className="text-xs sm:text-sm font-semibold text-amber-300">
                          MENGHUBUNGKAN KE AUDITOR MASTER (SESI: {clientPeer.targetCode || manualCode})...
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-red-300">
                        {clientPeer.errorMessage || `Koneksi ke sesi ${clientPeer.targetCode || manualCode} terputus.`}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {clientPeer.status === 'connected' ? (
                      <button
                        type="button"
                        onClick={refreshClientTelemetry}
                        disabled={telemetryLoading}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Wifi className="h-3.5 w-3.5" />
                        <span>{telemetryLoading ? 'Mengirim...' : 'Kirim Telemetri'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => clientPeer.connectToMaster(clientPeer.targetCode || manualCode)}
                        disabled={clientPeer.status === 'connecting'}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                      >
                        <span>{clientPeer.status === 'connecting' ? 'Menyambung...' : 'Sambung Ulang'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDirectUrlJoin(false);
                        clientPeer.disconnect();
                      }}
                      className="min-h-[36px] rounded-lg border border-slate-600 bg-[#0A192F] px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Putuskan Sesi
                    </button>
                  </div>
                </div>

                <ClientModules
                  payload={clientPayload}
                  iocRules={iocRules}
                  telemetryLoading={telemetryLoading}
                  onRefreshTelemetry={refreshClientTelemetry}
                  onUpdateBugreport={handleUpdateBugreport}
                  onAddLinkInspection={handleAddLinkInspection}
                  onAddExifAudit={handleAddExifAudit}
                  onMarkExifSanitized={handleMarkExifSanitized}
                  onUpdateChecklist={handleUpdateChecklist}
                />
              </div>
            )}
          </div>
        )}

        {/* MODE LOOPBACK TEST */}
        {mode === 'loopback' && (
          <div className="space-y-5">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-[#112240] p-2">
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setLoopbackPane('client')}
                  className={`flex-1 sm:flex-initial min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    loopbackPane === 'client'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Panel Input Client (5 Modul Skrining)
                </button>
                <button
                  type="button"
                  onClick={() => setLoopbackPane('master')}
                  className={`flex-1 sm:flex-initial min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    loopbackPane === 'master'
                      ? 'bg-[#D4AF37] text-[#0A192F]'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Konsol Auditor Master (Skor & SITREP)
                </button>
              </div>

              <span className="hidden md:inline-block px-3 font-mono text-xs text-slate-400">
                Mode Uji Mandiri · Zero-Cloud Local Loopback
              </span>
            </div>

            {loopbackPane === 'client' ? (
              <ClientModules
                payload={clientPayload}
                iocRules={iocRules}
                telemetryLoading={telemetryLoading}
                onRefreshTelemetry={refreshClientTelemetry}
                onUpdateBugreport={handleUpdateBugreport}
                onAddLinkInspection={handleAddLinkInspection}
                onAddExifAudit={handleAddExifAudit}
                onMarkExifSanitized={handleMarkExifSanitized}
                onUpdateChecklist={handleUpdateChecklist}
              />
            ) : (
              <MasterDashboard
                isLoopback
                connectionStatus="connected"
                connectionError={null}
                connectedClientPeerId="LOCAL-LOOPBACK"
                payload={clientPayload}
                onSendCommand={handleMasterCommandOnClient}
                onSaveToHistory={(sitrep) => handleSaveAuditHistory(clientPayload, sitrep, 'loopback')}
              />
            )}
          </div>
        )}
      </main>

      <QRScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanSuccess={handleQrScanSuccess}
      />

      <EmergencyIsolationOverlay
        visible={
          (mode === 'client' || mode === 'loopback') &&
          clientPayload.emergencyIsolationActive &&
          !isolationModalDismissed
        }
        onAcknowledge={() => {
          setIsolationModalDismissed(true);
          if (mode === 'loopback') {
            setClientPayload((prev) => ({
              ...prev,
              emergencyIsolationActive: false,
            }));
          }
        }}
      />

      <HistoryAndRulesModal
        isOpen={modalOpen}
        initialTab={modalInitialTab}
        history={auditHistory}
        iocRules={iocRules}
        onClose={() => setModalOpen(false)}
        onDeleteHistory={handleDeleteHistory}
      />

      <OfflineIndicator />
    </div>
  );
}
