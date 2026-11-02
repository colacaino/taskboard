import { cn } from "./cn"

export const Spinner = ({ className, label }: { className?: string; label?: string }) => (
  <span
    role={label ? "status" : undefined}
    aria-label={label}
    className={cn("inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70", className)}
  />
)

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn("animate-pulse rounded-md bg-line/70", className)} />
)

export const PageLoader = ({ label = "Cargando" }: { label?: string }) => (
  <div className="grid min-h-screen place-items-center bg-canvas text-muted">
    <Spinner className="size-6" label={label} />
  </div>
)
