import React, { useState } from 'react';
import { BookOpen, Check, Copy, History, Trash2, X } from 'lucide-react';
import type { IoCRule, SavedAuditSession } from '../types/audit';
import { formatIndonesianTimestamp } from '../utils/reportGenerator';

interface HistoryAndRulesModalProps {
  isOpen: boolean;
  initialTab: 'history' | 'rules';
  history: SavedAuditSession[];
  iocRules: IoCRule[];
  onClose: () => void;
  onDeleteHistory: (id: string) => void;
}

export const HistoryAndRulesModal: React.FC<HistoryAndRulesModalProps> = ({
  isOpen,
  initialTab,
  history,
  iocRules,
  onClose,
  onDeleteHistory,
}) => {
  const [tab, setTab] = useState<'history' | 'rules'>(initialTab);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleCopySitrep = async (session: SavedAuditSession) => {
    try {
      await navigator.clipboard.writeText(session.sitrepText);
      setCopiedId(session.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700 bg-[#112240] shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === 'history'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <History className="h-4 w-4" />
              <span>Riwayat Audit Lokal ({history.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === 'rules'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>Aturan Deteksi IoC Offline ({iocRules.length})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Tutup jendela"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'history' ? (
            history.length === 0 ? (
              <div className="rounded-lg border border-slate-700/60 bg-[#0A192F]/70 p-8 text-center text-sm text-slate-400">
                Belum ada riwayat pemeriksaan yang disimpan di penyimpanan lokal perangkat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/70 bg-[#0A192F]/80">
                {history.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">{item.deviceLabel}</span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="font-mono text-xs text-slate-300">{item.osGuess}</span>
                        <span className="text-xs text-slate-400">·</span>
                        <span
                          className={`font-mono text-xs font-bold ${
                            item.riskScore >= 75
                              ? 'text-red-400'
                              : item.riskScore >= 50
                                ? 'text-orange-400'
                                : item.riskScore >= 25
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                          }`}
                        >
                          Skor {item.riskScore}/100 ({item.riskTier})
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {formatIndonesianTimestamp(item.savedAt)} · Mode {item.mode === 'loopback' ? 'Uji Mandiri' : 'Master P2P'} · {item.anomalyCount} anomali
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopySitrep(item)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-600 bg-[#112240] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === item.id ? 'Disalin' : 'Salin SITREP'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteHistory(item.id)}
                        className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer"
                        aria-label="Hapus riwayat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="divide-y divide-slate-800 rounded-lg border border-slate-700/70 bg-[#0A192F]/80">
              {iocRules.map((rule) => (
                <div key={rule.id} className="p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {rule.id} · {rule.title}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        rule.severity === 'critical'
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-orange-500/20 text-orange-300'
                      }`}
                    >
                      {rule.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{rule.description}</p>
                  <p className="font-mono text-[11px] text-slate-400 break-all">
                    Regex: /{rule.patternSource}/{rule.flags}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
