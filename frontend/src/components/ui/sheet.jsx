import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva } from 'class-variance-authority';
import { X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;
const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-50 bg-[#0B1120]/65 backdrop-blur-[2px]', className)}
    {...props}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  'fixed z-50 flex flex-col gap-4 bg-surface text-ink shadow-[var(--shadow-sheet-md)] transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-valley-ink',
  {
    variants: {
      side: {
        top: 'inset-x-0 top-0 border-b border-mountain',
        bottom: 'inset-x-0 bottom-0 border-t border-mountain',
        start: 'inset-y-0 start-0 h-full w-[min(20rem,88vw)] border-e border-mountain',
        end: 'inset-y-0 end-0 h-full w-[min(20rem,88vw)] border-s border-mountain',
      },
    },
    defaultVariants: {
      side: 'end',
    },
  }
);

const SheetContent = React.forwardRef(
  ({ side = 'end', className, children, closeLabel = 'Close', ...props }, ref) => (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        ref={ref}
        className={cn(sheetVariants({ side }), 'p-5', className)}
        {...props}
      >
        {children}
        <SheetPrimitive.Close
          aria-label={closeLabel}
          className="absolute top-3.5 end-3.5 inline-flex h-11 w-11 items-center justify-center rounded-sm border border-transparent text-ink-secondary transition-colors hover:border-mountain hover:bg-recessed hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <X size={20} aria-hidden="true" />
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
);
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, ...props }) => (
  <div className={cn('flex flex-col space-y-1 text-start pe-12', className)} {...props} />
);
SheetHeader.displayName = 'SheetHeader';

const SheetTitle = React.forwardRef(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn('font-display text-base font-semibold text-ink', className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn('text-xs text-ink-secondary', className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
};
