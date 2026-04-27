import React from 'react';
import { SaudiRiyalLogo } from './SaudiRiyalLogo';
import { useLanguage } from '../lib/LanguageContext';

export function CurrencyValue({ amount, className = "" }: { amount: number, className?: string }) {
  const { language } = useLanguage();
  const formatted = amount.toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US');
  
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span>{formatted}</span>
      <SaudiRiyalLogo className="w-[1.2em] h-[1.2em]" />
    </span>
  );
}
