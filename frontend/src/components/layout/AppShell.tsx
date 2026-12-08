import * as Dialog from "@radix-ui/react-dialog"
import type React from "react"
import { useState } from "react"
import { NavLink, useNavigate } from "react-router-dom"
import {
  Check,
  ChevronsUpDown,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Plus,
  Settings2,
  ShieldCheck,
  Sun,
  UserRound,
  X,
} from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { useRegistrationOpen } from "../../services/publicConfig"
import { useWorkspace } from "../../contexts/WorkspaceContext"
import { useTheme, type ThemePreference } from "../../contexts/ThemeContext"
import { useConnectionStatus } from "../../contexts/SocketContext"
import toast from "react-hot-toast"
import { workspaceAPI } from "../../services/workspaceAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Avatar, Button, Field, IconButton, Input, Logo, Menu, MenuItem, MenuLabel, MenuSeparator, Modal, cn } from "../ui"
import { NotificationBell, NotificationsProvider } from "./NotificationBell"
import { ActiveWork } from "./ActiveWork"

const PLAN_LABEL: Record<string, string> = { free: "Gratis", pro: "Pro", team: "Team", enterprise: "Enterprise", pilot: "Piloto" }

const CreateWorkspaceModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { refresh, setActiveWorkspace } = useWorkspace()
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      const created = await workspaceAPI.create({ name: name.trim() })
      await refresh()
      setActiveWorkspace(created)
      toast.success(`Workspace "${created.name}" creado`)
      setName("")
      onClose()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear el workspace"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo workspace"
      description="Útil para separar clientes o áreas. Cada workspace tiene su propio plan y sus miembros."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="create-workspace-form" loading={saving} disabled={!name.trim()}>
            Crear workspace
          </Button>
        </>
      }
    >
      <form id="create-workspace-form" onSubmit={submit}>
        <Field label="Nombre">{(props) => <Input {...props} autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ej.: Cliente Andes" />}</Field>
      </form>
    </Modal>
  )
}

const WorkspaceSwitcher = () => {
  const { workspaces, activeWorkspace, setActiveWorkspace } = useWorkspace()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)

  if (!activeWorkspace) return <div className="h-11" />

  return (
    <>
    <CreateWorkspaceModal open={creating} onClose={() => setCreating(false)} />
    <Menu
      align="start"
      trigger={
        <button className="flex w-full items-center gap-2.5 rounded-md border border-white/10 bg-deep-raised px-2.5 py-2 text-left transition-colors hover:border-white/25">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-highlight font-display text-sm font-bold text-on-highlight">
            {activeWorkspace.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-on-deep">{activeWorkspace.name}</span>
            <span className="block text-2xs text-on-deep-muted">Plan {PLAN_LABEL[activeWorkspace.plan] ?? activeWorkspace.plan}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-on-deep-muted" />
        </button>
      }
    >
      <MenuLabel>Tus workspaces</MenuLabel>
      {workspaces.map((workspace) => (
        <MenuItem key={workspace._id} onSelect={() => setActiveWorkspace(workspace)}>
          <span className="flex-1 truncate">{workspace.name}</span>
          {workspace._id === activeWorkspace._id && <Check className="!text-brand-ink" />}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<Settings2 />} onSelect={() => navigate("/workspace/settings")}>
        Configurar workspace
      </MenuItem>
      <MenuItem icon={<Plus />} onSelect={() => setCreating(true)}>
        Crear workspace
      </MenuItem>
    </Menu>
    </>
  )
}

const PlanUsage = () => {
  const { activeWorkspace } = useWorkspace()
  const registrationOpen = useRegistrationOpen()
  const maxBoards = activeWorkspace?.limits?.maxBoards
  if (!activeWorkspace || typeof maxBoards !== "number" || !Number.isFinite(maxBoards)) return null

  const used = activeWorkspace.boardCount ?? 0
  const ratio = Math.min(used / maxBoards, 1)
  const full = used >= maxBoards

  return (
    <div className="rounded-md border border-white/10 bg-white/[0.05] px-3 py-2.5 text-on-deep">
      <div className="flex items-baseline justify-between text-2xs">
        <span className="text-on-deep-muted">Tableros compartidos</span>
        <span className="font-medium tabular-nums">
          {used} de {maxBoards}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={cn("h-full rounded-full", full ? "bg-danger" : "bg-highlight")} style={{ width: `${ratio * 100}%` }} />
      </div>
      {activeWorkspace.plan === "free" && registrationOpen === true && (
        <NavLink to="/workspace/upgrade" className="mt-2 inline-block text-2xs font-medium text-highlight underline underline-offset-2">
          Ver planes
        </NavLink>
      )}
    </div>
  )
}

const PILOT_NOTICE_DAYS = 14

const PilotBanner = () => {
  const { activeWorkspace } = useWorkspace()
  if (activeWorkspace?.plan !== "pilot" || !activeWorkspace.pilotEndsAt) return null
  const ends = new Date(activeWorkspace.pilotEndsAt)
  const daysLeft = Math.ceil((ends.getTime() - Date.now()) / 86_400_000)
  if (daysLeft > PILOT_NOTICE_DAYS) return null
  const date = ends.toLocaleDateString("es", { day: "numeric", month: "long" })
  return (
    <p role="status" className="bg-highlight-soft px-4 py-2 text-sm text-ink sm:px-6 lg:px-10">
      {daysLeft > 0
        ? `El piloto de ${activeWorkspace.name} termina el ${date}. Desde ese día podrán ver y descargar todo, pero no agregar ni cambiar información.`
        : `El piloto de ${activeWorkspace.name} terminó el ${date}. Pueden ver y descargar todo, pero no agregar ni cambiar información. No se borró nada.`}
    </p>
  )
}

const UserMenu = () => {
  const { state, logout } = useAuth()
  const navigate = useNavigate()
  const { preference, setPreference } = useTheme()
  const themes: Array<{ value: ThemePreference; label: string; icon: React.ReactNode }> = [
    { value: "light", label: "Claro", icon: <Sun /> },
    { value: "dark", label: "Oscuro", icon: <Moon /> },
    { value: "system", label: "Según el sistema", icon: <Monitor /> },
  ]

  return (
    <Menu
      align="start"
      side="top"
      trigger={
        <button aria-label={`Cuenta de ${state.user?.name ?? ""}`} className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-on-deep transition-colors hover:bg-white/[0.07]">
          <Avatar name={state.user?.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{state.user?.name}</span>
            <span className="block truncate text-2xs text-on-deep-muted">{state.user?.email}</span>
          </span>
        </button>
      }
    >
      <MenuItem icon={<UserRound />} onSelect={() => navigate("/account")}>
        Mi cuenta
      </MenuItem>
      <MenuSeparator />
      <MenuLabel>Apariencia</MenuLabel>
      {themes.map((theme) => (
        <MenuItem key={theme.value} icon={theme.icon} onSelect={() => setPreference(theme.value)}>
          <span className="flex-1">{theme.label}</span>
          {preference === theme.value && <Check className="!text-brand-ink" />}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<LogOut />} onSelect={logout}>
        Cerrar sesión
      </MenuItem>
    </Menu>
  )
}

const NavItem = ({ to, icon, children, onNavigate }: { to: string; icon: React.ReactNode; children: React.ReactNode; onNavigate?: () => void }) => (
  <NavLink
    to={to}
    onClick={onNavigate}
    className={({ isActive }) =>
      cn(
        "relative flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors [&_svg]:size-[18px]",
        isActive
          ? "bg-white/[0.12] font-medium text-white [&_svg]:text-highlight"
          : "text-on-deep-muted hover:bg-white/[0.06] hover:text-on-deep",
      )
    }
  >
    {({ isActive }) => (
      <>
        {isActive && <span aria-hidden className="absolute top-2 bottom-2 -left-3 w-1 rounded-r-sm bg-highlight" />}
        {icon}
        {children}
      </>
    )}
  </NavLink>
)

const SidebarContent = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { state } = useAuth()
  return (
    <div className="flex h-full flex-col gap-6 bg-deep px-3 py-4 text-on-deep [&_:focus-visible]:outline-highlight">
      <div className="flex items-center justify-between px-1">
        <Logo inverse />
        <NotificationBell inverse />
      </div>
      <WorkspaceSwitcher />
      <nav aria-label="Principal" className="flex flex-col gap-0.5">
        <NavItem to="/dashboard" icon={<LayoutGrid />} onNavigate={onNavigate}>
          Tableros
        </NavItem>
        <NavItem to="/my-tasks" icon={<ClipboardList />} onNavigate={onNavigate}>
          Mis tareas
        </NavItem>
        <NavItem to="/workspace/settings" icon={<Settings2 />} onNavigate={onNavigate}>
          Workspace
        </NavItem>
        {state.user?.role === "superadmin" && (
          <NavItem to="/admin" icon={<ShieldCheck />} onNavigate={onNavigate}>
            Administración
          </NavItem>
        )}
      </nav>
      <div className="mt-auto flex flex-col gap-3">
        <ActiveWork onNavigate={onNavigate} />
        <PlanUsage />
        <UserMenu />
      </div>
    </div>
  )
}

const ConnectionBanner = () => {
  const status = useConnectionStatus()
  if (status !== "offline") return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-highlight px-4 py-1.5 text-xs font-medium text-on-highlight">
      <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-on-highlight" />
      Sin conexión en tiempo real. Reintentando; los cambios de otras personas aparecerán al reconectar.
    </div>
  )
}

export const AppShell = ({ children }: { children: React.ReactNode }) => {
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <NotificationsProvider>
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="sticky top-0 hidden h-screen bg-deep lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/95 px-3 backdrop-blur lg:hidden">
        <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <Dialog.Trigger asChild>
            <IconButton label="Abrir menú">
              <MenuIcon />
            </IconButton>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-deep shadow-pop focus:outline-none data-[state=open]:animate-[slide-in-left_200ms_cubic-bezier(0.2,0.8,0.2,1)]">
              <Dialog.Title className="sr-only">Menú</Dialog.Title>
              <Dialog.Close asChild>
                <IconButton label="Cerrar menú" className="absolute top-3 -right-11 bg-surface">
                  <X />
                </IconButton>
              </Dialog.Close>
              <SidebarContent onNavigate={() => setDrawerOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Logo />
        <NotificationBell />
      </header>

      <main className="min-w-0">
        <ConnectionBanner />
        <PilotBanner />
        {children}
      </main>
    </div>
    </NotificationsProvider>
  )
}

export const PageHeader = ({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}) => (
  <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
    <div className="min-w-0">
      <h1 className="text-xl sm:text-2xl">{title}</h1>
      {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
)

export const PageContainer = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-9", className)}>{children}</div>
)
