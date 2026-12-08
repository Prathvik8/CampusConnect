import React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
  label?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, error, id, ...props }, ref) => {
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
            {label}
          </label>
        )}
        <input
          type={type}
          id={id}
          ref={ref}
          suppressHydrationWarning
          className={cn(
            'flex h-11 sm:h-10 w-full rounded-[6px] border border-[#E5E4DF] bg-white px-3 py-2 text-base sm:text-sm text-[#191B20] placeholder:text-[#686C75]/70 focus:outline-none focus:ring-2 focus:ring-[#3457D5] focus:border-transparent transition-all disabled:cursor-not-allowed disabled:opacity-50',
            error && 'border-[#B43C3C] focus:ring-[#B43C3C]',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-[#B43C3C]">{error}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';
