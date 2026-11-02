import { forwardRef } from "react"
import type React from "react"
import { Spinner } from "./Spinner"
import { cn } from "./cn"

type Variant = "primary" | "secondary" | "ghost" | "danger"
type Size = "sm" | "md" | "lg"

const variants: Record<Variant, string> = {
  primary:
    "bg-brand text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(31_20_82/0.3)] hover:bg-brand-hover active:translate-y-px disabled:bg-brand/45 disabled:shadow-none dark:text-[#120c2e]",
  secondary: "bg-surface text-ink border border-line-strong shadow-edge hover:border-brand/50 hover:text-brand-ink disabled:text-faint",
  ghost: "text-ink hover:bg-brand-soft hover:text-brand-ink disabled:text-faint",
  danger: "bg-danger text-white hover:bg-danger/90 active:translate-y-px disabled:bg-danger/40 dark:text-[#2a0904]",
}

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-9 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2.5",
}

// eslint-disable-next-line react-refresh/only-export-components
export const buttonClasses = (variant: Variant = "primary", size: Size = "md", className?: string) =>
  cn(
    "inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] disabled:cursor-not-allowed [&_svg]:size-4",
    variants[variant],
    sizes[size],
    className,
  )

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, icon, className, children, disabled, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
      {...props}
    >
      {loading ? <Spinner className="size-4" /> : icon}
      {children}
    </button>
  ),
)
Button.displayName = "Button"

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  size?: "sm" | "md"
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, size = "md", className, children, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-brand-soft hover:text-brand-ink disabled:opacity-40",
        size === "sm" ? "size-7 [&_svg]:size-3.5" : "size-9 [&_svg]:size-4",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  ),
)
IconButton.displayName = "IconButton"
