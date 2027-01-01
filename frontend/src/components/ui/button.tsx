import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center strong-text tracking-[-0.05em] max-w-full text-center lowercase select-none active:translate-y-px disabled:pointer-events-none disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60",
  {
    variants: {
      variant: {
        default: "bg-(--ink) text-(--surface) shadow-[inset_0_0_0_3px_var(--ink)] hover:bg-transparent hover:text-(--ink)",
        outline: "shadow-[inset_0_0_0_3px_var(--ink)] hover:bg-(--ink) hover:text-(--surface)",
        ghost: "underline decoration-2 underline-offset-4 hover:decoration-4",
      },
      size: {
        default: "min-h-12 px-4.5 py-2 text-base leading-tight",
        sm: "min-h-11 px-3.5 py-2 text-sm leading-tight",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  busy = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Does nothing for now. Unlike when disabled, it keeps the keyboard focus. */
    busy?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
      {...(busy && { "aria-disabled": true, onClick: (event: React.MouseEvent) => event.preventDefault() })}
    />
  )
}

export { Button, buttonVariants }
