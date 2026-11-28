import type { SVGProps } from 'react';

interface StretchIconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number | string;
  strokeWidth?: number | string;
}

/**
 * Eine Figur im Ausfallschritt, ein Arm nach oben gestreckt - Dehnen. Props wie
 * bei `MobilityIcon`; selbst gezeichnet, lucide hat keine passende.
 */
export function StretchIcon({ size = 24, strokeWidth = 2, className, ...rest }: StretchIconProps) {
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
      <circle cx="15.3" cy="8.7" r="2" />
      {/* Rumpf, zur Seite geneigt */}
      <path d="M8.6 14C9.85 12.6 10.4 9.6 13.1 8.8" />
      {/* Arme: einer gestreckt nach oben, einer nach unten */}
      <path d="M11.7 9.1 9.9 3.7" />
      <path d="m11.9 9.2 1.2 6" />
      {/* Beine im Ausfallschritt */}
      <path d="M8.6 14 6 22" />
      <path d="M8.6 14 13 21.5" />
    </svg>
  );
}
