import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'error' | 'outline';
}

export function Badge({ className, variant = 'default', children, ...props }: BadgeProps) {
  const variants = {
    default: 'bg-[#E9EDFF] text-[#3457D5] border-transparent',
    success: 'bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD]',
    warning: 'bg-[#FEF7EB] text-[#A96818] border-[#FCE1B6]',
    error: 'bg-[#FDF0F0] text-[#B43C3C] border-[#F8C8C8]',
    outline: 'bg-white text-[#686C75] border-[#E5E4DF]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border tracking-wide uppercase',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
