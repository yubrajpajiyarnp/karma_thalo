import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold border-2 border-outline rounded-[var(--radius-control)] transition-[transform,box-shadow] duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent shadow-hard-sm hover:-translate-x-px hover:-translate-y-px",
        secondary: "bg-surface text-text shadow-hard-sm hover:-translate-x-px hover:-translate-y-px",
        marigold: "bg-marigold text-on-marigold shadow-hard-sm hover:-translate-x-px hover:-translate-y-px",
        critical: "bg-critical text-on-critical shadow-hard-sm hover:-translate-x-px hover:-translate-y-px",
        ghost: "border-transparent bg-transparent text-text hover:bg-tint active:translate-0",
      },
      size: {
        sm: "h-8 px-3 text-[13px]",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-5 text-base",
        icon: "size-10 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
