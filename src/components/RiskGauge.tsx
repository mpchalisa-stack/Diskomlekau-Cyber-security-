import React from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { RiskAssessment } from '../types/audit';

interface RiskGaugeProps {
  assessment: RiskAssessment;
}

export const RiskGauge: React.FC<RiskGaugeProps> = ({ assessment }) => {
  const { score, tier, breakdown } = assessment;

  const tierMeta = {
    AMAN: {
      color: '#10B981',
      textClass: 'text-emerald-400',
      borderClass: 'border-emerald-500/40',
      bgClass: 'bg-emerald-500/10',
      icon: CheckCircle2,
      subtitle: 'Tidak terdeteksi indikator kompromi kritis',
    },
    WASPADA: {
      color: '#F59E0B',
      textClass: 'text-amber-400',
      borderClass: 'border-amber-500/40',
      bgClass: 'bg-amber-500/10',
      icon: AlertTriangle,
      subtitle: 'Ditemukan eksposur izin atau metadata berlebih',
    },
    'RISIKO TINGGI': {
      color: '#F97316',
      textClass: 'text-orange-400',
      borderClass: 'border-orange-500/40',
      bgClass: 'bg-orange-500/10',
      icon: ShieldAlert,
      subtitle: 'Anomali signifikan — perlu mitigasi segera',
    },
    KRITIS: {
      color: '#EF4444',
      textClass: 'text-red-400',
      borderClass: 'border-red-500/40',
      bgClass: 'bg-red-500/10',
      icon: AlertOctagon,
      subtitle: 'Indikasi kuat malware / penyadapan / MITM',
    },
  }[tier];

  const TierIcon = tierMeta.icon;

  // Semi-circle geometry: center (140, 130), radius 100, angle 180deg -> 0deg
  const radius = 100;
  const cx = 140;
  const cy = 132;
  const clampedScore = Math.max(0, Math.min(100, score));
  const needleAngleRad = Math.PI - (clampedScore / 100) * Math.PI;
  const needleX = cx + (radius - 16) * Math.cos(needleAngleRad);
  const needleY = cy - (radius - 16) * Math.sin(needleAngleRad);

  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clampedScore / 100);

  const breakdownRows = [
    { label: 'Izin Sensor Browser', value: breakdown.permissions, max: 25 },
    { label: 'Jaringan & WebRTC IP', value: breakdown.networkWebRtc, max: 20 },
    { label: 'Forensik Log (Bugreport)', value: breakdown.bugreport, max: 60 },
    { label: 'Tautan & Ekstensi File', value: breakdown.linksAndFiles, max: 25 },
    { label: 'Metadata EXIF & GPS', value: breakdown.exifMetadata, max: 18 },
    { label: 'Checklist OPSEC Akun', value: breakdown.opsecChecklist, max: 25 },
  ];

  return (
    <div className="rounded-xl border border-slate-700/70 bg-[#112240] p-5">
      <div className="flex flex-col items-center">
        <svg
          viewBox="0 0 280 156"
          className="w-full max-w-[270px] overflow-visible"
          role="img"
          aria-label={`Skor risiko perangkat ${score} dari 100, status ${tier}`}
        >
          {/* Outer subtle track */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="#1E293B"
            strokeWidth="16"
            strokeLinecap="round"
          />

          {/* Zone reference arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={tierMeta.color}
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1), stroke 250ms ease' }}
          />

          {/* Inner tick arc */}
          <path
            d={`M ${cx - 76} ${cy} A 76 76 0 0 1 ${cx + 76} ${cy}`}
            fill="none"
            stroke="#1E3A8A"
            strokeWidth="2"
            strokeDasharray="3 7"
            opacity="0.7"
          />

          {/* Scale labels */}
          <text x="34" y="148" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono, monospace">
            0
          </text>
          <text x="132" y="20" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono, monospace">
            50
          </text>
          <text x="234" y="148" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono, monospace">
            100
          </text>

          {/* Needle */}
          <line
            x1={cx}
            y1={cy}
            x2={needleX}
            y2={needleY}
            stroke="#D4AF37"
            strokeWidth="3"
            strokeLinecap="round"
            style={{ transition: 'all 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
          <circle cx={cx} cy={cy} r="6" fill="#D4AF37" />
          <circle cx={cx} cy={cy} r="2.5" fill="#0A192F" />

          {/* Score figure */}
          <text
            x={cx}
            y={cy - 26}
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="34"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {score}
          </text>
          <text
            x={cx}
            y={cy - 10}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="10"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            SKOR RISIKO / 100
          </text>
        </svg>

        <div
          className={`mt-2 flex items-center gap-2 rounded-lg border px-3.5 py-2 ${tierMeta.borderClass} ${tierMeta.bgClass}`}
        >
          <TierIcon className={`h-4 w-4 shrink-0 ${tierMeta.textClass}`} />
          <span className={`font-mono text-sm font-bold tracking-wide ${tierMeta.textClass}`}>
            {tier}
          </span>
        </div>
        <p className="mt-2 text-center text-xs text-slate-400">{tierMeta.subtitle}</p>
      </div>

      <div className="mt-5 space-y-2.5 border-t border-slate-700/60 pt-4">
        <div className="text-xs font-semibold text-slate-300">Kontribusi Skor per Dimensi</div>
        {breakdownRows.map((row) => {
          const pct = Math.min(100, Math.round((row.value / row.max) * 100));
          return (
            <div key={row.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{row.label}</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  +{row.value} pts
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0A192F]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${pct}%`,
                    backgroundColor:
                      pct >= 65 ? '#EF4444' : pct >= 30 ? '#F59E0B' : row.value > 0 ? '#3B82F6' : '#1E293B',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
