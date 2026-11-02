import { forwardRef, useId } from "react"
import type React from "react"
import { cn } from "./cn"

const control =
  "rounded-md border border-line-strong bg-surface text-sm text-ink placeholder:text-faint transition-colors hover:border-muted/60 focus:border-brand focus:shadow-[0_0_0_3px_var(--brand-soft)] focus:outline-none focus-visible:outline-none disabled:bg-sunken disabled:text-faint aria-[invalid=true]:border-danger"

const widthOf = (className?: string) => (className && /(^|\s)(w-|flex-1)/.test(className) ? undefined : "w-full")

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(control, "h-10 px-3", widthOf(className), className)} {...props} />,
)
Input.displayName = "Input"

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, rows = 3, ...props }, ref) => (
    <textarea ref={ref} rows={rows} className={cn(control, "w-full px-3 py-2 leading-relaxed", className)} {...props} />
  ),
)
Textarea.displayName = "Textarea"

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(control, widthOf(className), "h-10 appearance-none bg-[length:16px] bg-[right_0.6rem_center] bg-no-repeat pr-8 pl-3", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a929a' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      {...props}
    >
      {children}
    </select>
  ),
)
Select.displayName = "Select"

interface FieldProps {
  label: string
  hint?: React.ReactNode
  error?: string | null
  aside?: React.ReactNode
  className?: string
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => React.ReactNode
}

export const Field = ({ label, hint, error, aside, className, children }: FieldProps) => {
  const id = useId()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-xs font-medium text-ink">
          {label}
        </label>
        {aside}
      </div>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export const FormError = ({ children }: { children?: React.ReactNode }) =>
  children ? (
    <div role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
      {children}
    </div>
  ) : null
