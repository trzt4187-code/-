import React from 'react';

export function SaudiRiyalLogo({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path 
        d="M38 15L45 18V75L38 82V15Z" 
        fill="currentColor"
      />
      <path 
        d="M55 25L62 28V85L55 92V25Z" 
        fill="currentColor"
      />
      <path 
        d="M25 60L45 55L45 65L25 70V60Z" 
        fill="currentColor"
      />
      <path 
        d="M45 50L70 42L70 52L45 60V50Z" 
        fill="currentColor"
      />
      <path 
        d="M62 60L80 55L80 65L62 70V60Z" 
        fill="currentColor"
      />
      <path 
        d="M50 78L70 73V83L50 88V78Z" 
        fill="currentColor"
      />
    </svg>
  );
}
