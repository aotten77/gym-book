import type { SVGProps } from 'react';

interface MobilityIconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number | string;
  strokeWidth?: number | string;
}

/**
 * Eine Standwaage von der Seite: Rumpf und Spielbein waagrecht, Standbein
 * senkrecht - Mobility statt Kraft. Props wie bei `RunIcon` und den
 * lucide-Icons; selbst gezeichnet, lucide hat keine passende.
 */
export function MobilityIcon({ size = 24, strokeWidth = 2, className, ...rest }: MobilityIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {/* Kopf */}
      <circle cx="20" cy="12" r="2" />
      {/* Rumpf */}
      <path d="M11 12h6" />
      {/* Spielbein, nach hinten gestreckt */}
      <path d="M11 12H2.5" />
      {/* Standbein */}
      <path d="M11 12v9.5" />
      {/* Arm */}
      <path d="m16 12.2-.3 3.6" />
    </svg>
  );
}
