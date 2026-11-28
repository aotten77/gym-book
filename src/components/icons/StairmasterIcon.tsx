import type { SVGProps } from 'react';

interface StairmasterIconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number | string;
  strokeWidth?: number | string;
}

/**
 * Eine Treppe von der Seite, drei Stufen nach oben - Stairmaster. Props wie bei
 * `MobilityIcon`; selbst gezeichnet, lucide hat keine passende.
 */
export function StairmasterIcon({ size = 24, strokeWidth = 2, className, ...rest }: StairmasterIconProps) {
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
      {/* Boden, drei Stufen, oberer Absatz */}
      <path d="M2.5 20H9v-6h6V8h6.5" />
    </svg>
  );
}
