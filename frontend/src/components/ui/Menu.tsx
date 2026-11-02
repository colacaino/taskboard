import * as Dropdown from "@radix-ui/react-dropdown-menu"
import type React from "react"
import { cn } from "./cn"

export const Menu = ({
  trigger,
  children,
  align = "end",
  side = "bottom",
}: {
  trigger: React.ReactNode
  children: React.ReactNode
  align?: "start" | "end"
  side?: "top" | "bottom"
}) => (
  <Dropdown.Root>
    <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
    <Dropdown.Portal>
      <Dropdown.Content
        align={align}
        side={side}
        sideOffset={6}
        className="z-50 min-w-52 rounded-lg bg-surface p-1.5 text-sm text-ink shadow-pop data-[state=open]:animate-[pop-in_120ms_ease-out]"
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  </Dropdown.Root>
)

export const MenuItem = ({
  onSelect,
  icon,
  danger,
  children,
}: {
  onSelect?: () => void
  icon?: React.ReactNode
  danger?: boolean
  children: React.ReactNode
}) => (
  <Dropdown.Item
    onSelect={onSelect}
    className={cn(
      "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 outline-none select-none data-[highlighted]:bg-brand-soft data-[highlighted]:text-brand-ink [&_svg]:size-4 [&_svg]:text-muted data-[highlighted]:[&_svg]:text-brand-ink",
      danger && "text-danger [&_svg]:text-danger",
    )}
  >
    {icon}
    {children}
  </Dropdown.Item>
)

export const MenuLabel = ({ children }: { children: React.ReactNode }) => (
  <Dropdown.Label className="px-2.5 pt-1.5 pb-1 text-2xs text-muted">{children}</Dropdown.Label>
)

export const MenuSeparator = () => <Dropdown.Separator className="my-1 h-px bg-line" />
