import React from 'react';
import { Severity } from '../../types/security';

interface SeverityBadgeProps {
  severity: Severity | string;
  size?: 'sm' | 'md' | 'lg';
  showDot?: boolean;
}

export const SeverityBadge: React.FC<SeverityBadgeProps> = ({
  severity,
  size = 'md',
  showDot = true,
}) => {
  const norm = (severity || 'low').toLowerCase() as Severity;

  const styles: Record<Severity, { bg: string; text: string; border: string; dot: string }> = {
    critical: {
      bg: 'rgba(240, 82, 82, 0.15)',
      text: '#F87171',
      border: 'rgba(240, 82, 82, 0.35)',
      dot: '#F05252',
    },
    high: {
      bg: 'rgba(245, 158, 11, 0.15)',
      text: '#FBBF24',
      border: 'rgba(245, 158, 11, 0.35)',
      dot: '#F59E0B',
    },
    medium: {
      bg: 'rgba(56, 189, 248, 0.15)',
      text: '#38BDF8',
      border: 'rgba(56, 189, 248, 0.35)',
      dot: '#38BDF8',
    },
    low: {
      bg: 'rgba(34, 197, 94, 0.15)',
      text: '#4ADE80',
      border: 'rgba(34, 197, 94, 0.35)',
      dot: '#22C55E',
    },
    info: {
      bg: 'rgba(148, 163, 184, 0.15)',
      text: '#94A3B8',
      border: 'rgba(148, 163, 184, 0.35)',
      dot: '#94A3B8',
    },
  };

  const style = styles[norm] || styles.info;

  const sizeClasses = {
    sm: 'text-[11px] px-2 py-0.5 font-medium',
    md: 'text-xs px-2.5 py-1 font-semibold',
    lg: 'text-sm px-3 py-1.5 font-semibold',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md uppercase tracking-wider ${sizeClasses[size]}`}
      style={{
        backgroundColor: style.bg,
        color: style.text,
        border: `1px solid ${style.border}`,
      }}
    >
      {showDot && (
        <span
          className="w-1.5 h-1.5 rounded-full inline-block"
          style={{ backgroundColor: style.dot }}
        />
      )}
      {norm}
    </span>
  );
};

export default SeverityBadge;
