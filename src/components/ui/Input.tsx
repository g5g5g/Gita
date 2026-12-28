import React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-8 w-full rounded-lg border border-white/[0.1] bg-[#0B0E14]/85 px-3 text-[12.5px] text-text-primary placeholder:text-text-muted transition-colors focus:border-accent/80 focus:bg-[#0D1119] focus:outline-none disabled:opacity-50',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
