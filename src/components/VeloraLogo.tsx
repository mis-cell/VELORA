import React from 'react';

interface VeloraLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  surface?: 'dark' | 'light';
}

/**
 * Velora Brand Crest — Luminous Coral-Crimson to Cerulean-Aqua Feather-Inspired "V" Emblem
 * Crafted for Bally Jute Company Limited.
 */
export function VeloraLogo({
  size = 'md',
  showWordmark = true,
  subtitle = 'Bally Jute Co. Ltd.',
  surface = 'light',
}: VeloraLogoProps) {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const titleCls =
    size === 'sm'
      ? 'text-sm font-bold tracking-tight leading-none'
      : size === 'lg'
      ? 'text-xl font-bold tracking-tight leading-none'
      : 'text-base font-bold tracking-tight leading-none';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-label="Velora Emblem"
      >
        <defs>
          <linearGradient id="velora-feather-grad" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F23D5C" />
            <stop offset="52%" stopColor="#D6285A" />
            <stop offset="100%" stopColor="#189AB4" />
          </linearGradient>
          <linearGradient id="velora-quill-light" x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE4E8" />
            <stop offset="100%" stopColor="#CFF4FC" />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="42" height="42" rx="12" fill="url(#velora-feather-grad)" />
        <path
          d="M14 15L24 35L34 15"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19 15L24 25.5L29 15"
          stroke="url(#velora-quill-light)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <div className="min-w-0">
          <div
            className={`${titleCls} font-display ${
              surface === 'dark' ? 'text-white' : 'text-[#1F1926] dark:text-[#F6F3F8]'
            }`}
          >
            VELORA
          </div>
          {subtitle && (
            <div
              className={`text-[10px] mt-0.5 tracking-wide truncate ${
                surface === 'dark' ? 'text-[#E7D7DF]' : 'text-[#6E5F73] dark:text-[#A99BB0]'
              }`}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
