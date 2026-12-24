import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center font-heading font-bold max-w-full text-center select-none [text-shadow:none] active:translate-y-px disabled:pointer-events-none disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60",
  {
    variants: {
      variant: {
        default: "surface-vivid hover:shadow-[inset_0_0_0_4px_currentColor]",
        outline: "shadow-[inset_0_0_0_3px_currentColor] hover:shadow-[inset_0_0_0_5px_currentColor]",
        ghost: "underline decoration-2 underline-offset-4 hover:decoration-4",
      },
      size: {
        default: "min-h-12 px-4.5 py-2 text-2xl leading-none",
        sm: "min-h-11 px-3.5 py-2 text-xl leading-none",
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
