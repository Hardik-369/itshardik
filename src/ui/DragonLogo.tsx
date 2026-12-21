import type { CSSProperties } from 'react';
import dragonCrestImg from '../assets/images/dragon_crest_emblem_1797856011702.jpg';

interface DragonLogoProps {
  /** Retained for backwards compatibility with callers. */
  progress?: number;
  /** Subtle crimson ember aura on hero screens such as the finale ending overlay. */
  pulsing?: boolean;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/**
 * Custom generated heraldic dragon mascot emblem: brushed dark gunmetal,
 * crimson vermilion enamel scales, and antique tarnished gold trim.
 */
export function DragonLogo({
  pulsing = false,
  className = 'h-12 w-12',
  style,
  ariaLabel = 'Hardik Kawale dragon crest emblem',
}: DragonLogoProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#090b0f] ring-1 ring-[#c9a36a]/30 ${className}`}
      style={{
        boxShadow: pulsing
          ? '0 0 32px rgba(201, 56, 34, 0.28), inset 0 0 18px rgba(0, 0, 0, 0.65)'
          : '0 2px 10px rgba(0, 0, 0, 0.55)',
        ...style,
      }}
    >
      <img
        src={dragonCrestImg}
        alt={ariaLabel}
        draggable={false}
        className="h-full w-full scale-[1.22] object-cover select-none"
        style={{
          filter: pulsing ? 'contrast(1.06) saturate(1.08)' : 'contrast(1.04)',
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(9,11,15,0) 58%, rgba(9,11,15,0.62) 100%)',
        }}
      />
    </span>
  );
}
