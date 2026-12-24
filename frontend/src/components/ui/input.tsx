import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 appearance-none border-3 bg-transparent px-3 text-base placeholder:text-current/80 disabled:opacity-60 aria-invalid:border-l-[12px]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
