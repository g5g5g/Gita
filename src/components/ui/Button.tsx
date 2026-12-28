import React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'success' | 'ghost' | 'outline' | 'glass';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  default:
    'bg-elevated/90 text-text-primary border border-white/[0.1] hover:bg-hover hover:border-white/[0.16] active:bg-active shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
  glass:
    'bg-white/[0.04] text-text-primary border border-white/[0.14] hover:bg-white/[0.09] hover:border-white/[0.24] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]',
  primary:
    'bg-gradient-to-b from-[#33B1FF] to-[#1D88E2] text-white border border-[#72CEFF]/50 hover:brightness-110 active:brightness-95 cf-glow-accent',
  danger:
    'bg-gradient-to-b from-[#FF5E6F] to-[#DE3B4E] text-white border border-[#FF99A3]/45 hover:brightness-110 active:brightness-95 cf-glow-record',
  success:
    'bg-gradient-to-b from-[#2AD883] to-[#1BA662] text-white border border-[#7AF2B6]/45 hover:brightness-110 active:brightness-95 cf-glow-ready',
  ghost:
    'bg-transparent text-text-secondary border border-transparent hover:bg-white/[0.06] hover:text-text-primary',
  outline:
    'bg-transparent text-text-primary border border-white/[0.12] hover:bg-white/[0.06] hover:border-white/[0.22]',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-[11px] gap-1 rounded-md',
  sm: 'h-7 px-2.5 text-[12px] gap-1.5 rounded-md',
  md: 'h-8 px-3.5 text-[12.5px] gap-1.5 rounded-lg',
  lg: 'h-10 px-4 text-[13px] gap-2 rounded-lg font-semibold',
  icon: 'h-7 w-7 p-0 rounded-md justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap select-none cursor-pointer font-medium transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none disabled:shadow-none',
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';
