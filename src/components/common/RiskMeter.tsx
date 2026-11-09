import React from 'react';

interface RiskMeterProps {
  score: number;
  showBar?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const RiskMeter: React.FC<RiskMeterProps> = ({ score, showBar = true, size = 'md' }) => {
  const clampedScore = Math.min(100, Math.max(0, score));

  let color = '#22C55E';
  let label = 'Low';
  let bgRgba = 'rgba(34, 197, 94, 0.15)';

  if (clampedScore >= 85) {
    color = '#F05252';
    label = 'Critical';
    bgRgba = 'rgba(240, 82, 82, 0.15)';
  } else if (clampedScore >= 70) {
    color = '#F59E0B';
    label = 'High';
    bgRgba = 'rgba(245, 158, 11, 0.15)';
  } else if (clampedScore >= 40) {
    color = '#38BDF8';
    label = 'Medium';
    bgRgba = 'rgba(56, 189, 248, 0.15)';
  }

  const heightClass = size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-3' : 'h-2';
  const textClass = size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-base font-bold' : 'text-sm font-semibold';

  return (
    <div className="flex flex-col gap-1 min-w-[70px]">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-mono ${textClass}`} style={{ color }}>
          {clampedScore}
          <span className="text-[10px] text-slate-500 font-normal">/100</span>
        </span>
        <span
          className="text-[10px] px-1.5 py-0.2 rounded font-semibold uppercase tracking-wider"
          style={{ color, backgroundColor: bgRgba }}
        >
          {label}
        </span>
      </div>

      {showBar && (
        <div className={`w-full bg-slate-800/80 rounded-full overflow-hidden ${heightClass}`}>
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${clampedScore}%`,
              backgroundColor: color,
            }}
          />
        </div>
      )}
    </div>
  );
};

export default RiskMeter;
