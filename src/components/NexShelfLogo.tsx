import React from 'react';

interface NexShelfLogoProps {
  className?: string;
}

/**
 * Isometric open book whose pages morph into stacked horizontal shelves forming the monogram "N".
 */
export const NexShelfLogo: React.FC<NexShelfLogoProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left dark-emerald obsidian book cover & page block */}
      <path
        d="M12 49V16L29 24.5V53L12 49Z"
        fill="#10B981"
        fillOpacity="0.16"
        stroke="#F59E0B"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Right amber-kissed open folio */}
      <path
        d="M52 49V16L35 24.5V53L52 49Z"
        fill="#F59E0B"
        fillOpacity="0.12"
        stroke="#F59E0B"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Stacked shelf crossbars forming the geometric 'N' */}
      <path
        d="M17.5 27.5L46.5 41.5M17.5 36.5L46.5 22.5M32 23V51"
        stroke="#FDE68A"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
};
