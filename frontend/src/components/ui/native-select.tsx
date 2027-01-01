import * as React from "react"
import { cn } from "cn"

function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <div
      className={cn(
        "group/native-select relative w-fit has-[select:disabled]:opacity-60",
        className
      )}
      data-slot="native-select-wrapper"
    >
      <select
        data-slot="native-select"
        className="h-12 w-full min-w-0 appearance-none border-3 bg-transparent pr-10 pl-3 text-base aria-invalid:border-l-[12px]"
        {...props}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 14 9"
        fill="currentColor"
        className="pointer-events-none absolute top-1/2 right-3 w-4 -translate-y-1/2"
      >
        <path d="M0 0h4l3 4 3-4h4L7 9z" />
      </svg>
    </div>
  )
}

function NativeSelectOption({
  className,
  ...props
}: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  )
}

export { NativeSelect, NativeSelectOption }
