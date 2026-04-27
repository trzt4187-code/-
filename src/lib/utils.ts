import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, locale: string = 'en-US') {
  if (locale === 'ar') {
    return `${amount.toLocaleString('ar-SA')} ﷼`;
  }
  return `${amount.toLocaleString('en-US')} SAR`;
}
