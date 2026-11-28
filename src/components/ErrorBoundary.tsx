import React from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan tak terduga saat memuat aplikasi.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('DCS Runtime ErrorBoundary:', error, info);
  }

  handleReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // ignore cleanup failures
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A192F] text-slate-100 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-red-500/50 bg-[#112240] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-700/70 pb-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-500/20 text-red-400">
                <AlertOctagon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-red-400">
                  PEMULIHAN RUNTIME -DCS-
                </div>
                <h1 className="text-base font-bold text-white">
                  Aplikasi Mengalami Gangguan Render
                </h1>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Sistem mendeteksi kesalahan saat memuat modul antarmuka. Gunakan tombol di bawah untuk membersihkan cache sesi dan memuat ulang aplikasi.
            </p>

            <div className="rounded-lg border border-slate-700 bg-[#0A192F] p-3 font-mono text-xs text-red-200 break-words">
              {this.state.errorMessage}
            </div>

            <button
              type="button"
              onClick={this.handleReload}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#0A192F] hover:bg-[#e5c14f] transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Muat Ulang Aplikasi</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
