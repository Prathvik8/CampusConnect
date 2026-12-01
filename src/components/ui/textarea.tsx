import React from 'react';
import { cn } from '@/lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
  label?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, id, ...props }, ref) => {
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
            {label}
          </label>
        )}
        <textarea
          id={id}
          ref={ref}
          className={cn(
            'flex min-h-[100px] w-full rounded-[6px] border border-[#E5E4DF] bg-white px-3 py-2 text-sm text-[#191B20] placeholder:text-[#686C75]/70 focus:outline-none focus:ring-2 focus:ring-[#3457D5] focus:border-transparent transition-all disabled:cursor-not-allowed disabled:opacity-50',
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
Textarea.displayName = 'Textarea';
