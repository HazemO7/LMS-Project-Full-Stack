import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-cobalt text-on-cobalt shadow-[var(--shadow-cta)] hover:bg-cobalt-hover',
        accent: 'btn-accent border border-gold-deep/30 font-bold',
        ink: 'bg-ink text-canvas hover:opacity-90',
        secondary: 'bg-cobalt-soft text-cobalt-ink border border-valley-line hover:brightness-95 dark:hover:brightness-110',
        outline: 'border border-strong bg-surface text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] hover:bg-recessed',
        ghost: 'text-ink-secondary hover:bg-recessed hover:text-ink',
        destructive: 'bg-destructive text-destructive-foreground shadow-[0_2px_6px_rgba(185,28,28,0.22)] hover:opacity-90',
        link: 'text-cobalt-ink underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-11 px-4 py-2',
        sm: 'min-h-9 px-3 py-1.5 text-xs',
        lg: 'min-h-12 px-6 py-2.5 text-base',
        icon: 'h-11 w-11',
        'icon-sm': 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

const Button = React.forwardRef(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
