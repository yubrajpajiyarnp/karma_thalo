import { useId } from "react";

/**
 * The कर्म थलो mark: three board columns cut by one Himalayan ridge, a snow-capped golden peak
 * in the middle and the sun rising behind it. Work board + Nepal in one shape. Same drawing as
 * scripts/icons.ts, which makes the favicon and app icons.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  const clip = `kt-ridge-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 100 100" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <clipPath id={clip}>
          <path d="M0 100 V74 L50 14 L100 74 V100 Z" />
        </clipPath>
      </defs>
      <rect width="100" height="100" rx="24" fill="#1b1f4b" />
      <circle cx="75" cy="26" r="10" fill="#d9480f" />
      <g clipPath={`url(#${clip})`}>
        <rect x="15" y="14" width="20" height="68" rx="4" fill="#ffffff" />
        <rect x="40" y="10" width="20" height="72" rx="4" fill="#ffc233" />
        <rect x="65" y="14" width="20" height="68" rx="4" fill="#ffffff" />
        <path d="M40 10 H60 V31 L55 27 L50 32 L45 27 L40 31 Z" fill="#ffffff" />
      </g>
    </svg>
  );
}
