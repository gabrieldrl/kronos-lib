import React from 'react';

// Minimal Kronos logomark — a grid of dots clipped to a circle.
function KronosLogomark({ size = 20 }: { size?: number }) {
  const grid = 5;
  const dotR = 1.4;
  const spacing = size / grid;
  const center = size / 2;
  const radius = size / 2 - 0.5;

  const dots: { cx: number; cy: number }[] = [];
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const cx = spacing * col + spacing / 2;
      const cy = spacing * row + spacing / 2;
      const dx = cx - center;
      const dy = cy - center;
      if (Math.sqrt(dx * dx + dy * dy) <= radius) {
        dots.push({ cx, cy });
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      aria-hidden="true"
    >
      {dots.map(({ cx, cy }, i) => (
        <circle key={i} cx={cx} cy={cy} r={dotR} fill="currentColor" />
      ))}
    </svg>
  );
}

export interface KronosConnectButtonProps {
  /** URL on your server that initiates the Kronos OAuth flow. Defaults to "/api/kronos/connect". */
  connectUrl?: string;
  /** Show as already connected. When true the button is non-interactive and displays a connected state. */
  connected?: boolean;
  /** Called when the button is clicked (before navigation). */
  onClick?: (e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => void;
  className?: string;
  style?: React.CSSProperties;
}

const BASE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '10px',
  padding: '10px 18px',
  borderRadius: '8px',
  border: '1px solid #e2e2e2',
  background: '#ffffff',
  color: '#111111',
  fontSize: '14px',
  fontWeight: 500,
  fontFamily: 'inherit',
  lineHeight: 1,
  cursor: 'pointer',
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
  userSelect: 'none',
};

const CONNECTED: React.CSSProperties = {
  ...BASE,
  background: '#f6fdf6',
  border: '1px solid #c3e6c3',
  color: '#1a7a1a',
  cursor: 'default',
};

const CHECKMARK = (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="6.5" stroke="currentColor" />
    <path d="M4 7l2.2 2.2L10 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function KronosConnectButton({
  connectUrl = '/api/kronos/connect',
  connected = false,
  onClick,
  className,
  style,
}: KronosConnectButtonProps) {
  if (connected) {
    return (
      <span
        className={className}
        style={{ ...CONNECTED, ...style }}
        aria-label="Connected to Kronos"
      >
        <KronosLogomark size={18} />
        <span>Connected to Kronos</span>
        {CHECKMARK}
      </span>
    );
  }

  return (
    <a
      href={connectUrl}
      className={className}
      style={{ ...BASE, ...style }}
      onClick={onClick}
      aria-label="Connect to Kronos"
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = '0 1px 4px rgba(0,0,0,0.12)';
        (e.currentTarget as HTMLElement).style.borderColor = '#c0c0c0';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = '';
        (e.currentTarget as HTMLElement).style.borderColor = '#e2e2e2';
      }}
    >
      <KronosLogomark size={18} />
      <span>Connect to Kronos</span>
    </a>
  );
}
