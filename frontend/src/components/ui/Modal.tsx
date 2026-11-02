import * as Dialog from "@radix-ui/react-dialog"
import type React from "react"
import { X } from "lucide-react"
import { cn } from "./cn"

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: React.ReactNode
  size?: "sm" | "md" | "lg" | "xl"
  footer?: React.ReactNode
  children?: React.ReactNode
  className?: string
}

const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }

export const Modal = ({ open, onClose, title, description, size = "md", footer, children, className }: ModalProps) => (
  <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-[fade-in_120ms_ease-out]" />
      <Dialog.Content
        className={cn(
          "fixed inset-x-3 top-[6vh] z-50 mx-auto flex max-h-[88vh] flex-col rounded-lg bg-surface text-ink shadow-pop focus:outline-none data-[state=open]:animate-[pop-in_160ms_ease-out]",
          widths[size],
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
          <div className="min-w-0">
            <Dialog.Title className="font-display text-lg font-bold tracking-[-0.015em]">{title}</Dialog.Title>
            {description && <Dialog.Description className="mt-0.5 text-xs text-muted">{description}</Dialog.Description>}
          </div>
          <Dialog.Close
            aria-label="Cerrar"
            className="-mt-0.5 -mr-1.5 inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-brand-soft hover:text-brand-ink"
          >
            <X className="size-4" />
          </Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 rounded-b-lg border-t border-line bg-canvas/60 px-5 py-3">{footer}</footer>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
)
