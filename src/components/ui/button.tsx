'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading = false, children, disabled, ...props }, ref) => {
    const baseStyles = 'inline-flex items-center justify-center font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer';

    const variants = {
      primary: 'bg-[#3457D5] hover:bg-[#2643AA] text-white focus-visible:ring-[#3457D5]',
      secondary: 'bg-[#E9EDFF] hover:bg-[#D9E2FF] text-[#191B20] focus-visible:ring-[#3457D5]',
      outline: 'border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] focus-visible:ring-[#3457D5]',
      danger: 'bg-[#B43C3C] hover:bg-[#962F2F] text-white focus-visible:ring-[#B43C3C]',
      ghost: 'hover:bg-[#E5E4DF]/50 text-[#191B20] focus-visible:ring-[#3457D5]',
    };

    const sizes = {
      sm: 'h-8 px-3 text-xs rounded-[4px] gap-1.5',
      md: 'h-10 px-4 text-sm rounded-[6px] gap-2',
      lg: 'h-12 px-6 text-base rounded-[6px] gap-2.5',
    };

    return (
      <button
        ref={ref}
        suppressHydrationWarning
        disabled={disabled || isLoading}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        {...props}
      >
        {isLoading && (
          <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
