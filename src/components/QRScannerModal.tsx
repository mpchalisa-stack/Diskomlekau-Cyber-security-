import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X, AlertCircle } from 'lucide-react';

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
}) => {
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;

    handledRef.current = false;
    setCameraError(null);
    setStarting(true);

    const elementId = 'dcs-qr-reader-region';
    let mounted = true;

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(elementId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            if (handledRef.current) return;
            handledRef.current = true;
            scanner
              .stop()
              .catch(() => {})
              .finally(() => {
                onScanSuccess(decodedText);
              });
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        if (mounted) setStarting(false);
      } catch (err) {
        if (mounted) {
          setStarting(false);
          const msg = err instanceof Error ? err.message : String(err);
          setCameraError(
            `Tidak dapat mengakses kamera belakang (${msg}). Pastikan izin kamera diaktifkan atau gunakan kode pairing manual 6 karakter.`
          );
        }
      }
    };

    const timer = window.setTimeout(startScanner, 120);

    return () => {
      mounted = false;
      window.clearTimeout(timer);
      const activeScanner = scannerRef.current;
      scannerRef.current = null;
      if (activeScanner) {
        activeScanner
          .stop()
          .then(() => activeScanner.clear())
          .catch(() => {});
      }
    };
  }, [isOpen, onScanSuccess]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#112240] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/70 pb-3">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-[#D4AF37]" />
            <h3 className="text-base font-semibold text-white">Pindai QR Pairing Master</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Tutup pemindai QR"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          {cameraError ? (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <p>{cameraError}</p>
              </div>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-lg border border-slate-700 bg-[#0A192F]">
              <div id="dcs-qr-reader-region" className="min-h-[260px] w-full" />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#0A192F]/90 text-xs text-slate-300">
                  Mengaktifkan kamera belakang perangkat...
                </div>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-slate-400">
            Arahkan kamera ke QR Code pada layar Konsol Master untuk membangun kanal WebRTC P2P terenkripsi.
          </p>

          <button
            type="button"
            onClick={onClose}
            className="mt-4 w-full min-h-[44px] rounded-lg border border-slate-600 bg-[#0A192F] py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors"
          >
            Batal & Gunakan Kode Manual
          </button>
        </div>
      </div>
    </div>
  );
};
