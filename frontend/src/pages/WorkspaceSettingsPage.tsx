import React, { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Copy, Download, MoreHorizontal, Trash2 } from "lucide-react"
import toast from "react-hot-toast"
import { workspaceAPI, type Workspace, type WorkspaceAnalytics, type WorkspaceInvitation, type WorkspaceMember } from "../services/workspaceAPI"
import { useWorkspace } from "../contexts/WorkspaceContext"
import { useAuth } from "../contexts/AuthContext"
import { getApiErrorMessage } from "../utils/httpError"
import { useDocumentTitle } from "../utils/useDocumentTitle"
import { PageContainer, PageHeader } from "../components/layout/AppShell"
import { BillingSection } from "../components/workspace/BillingSection"
import { useRegistrationOpen } from "../services/publicConfig"
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  PageLoader,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  buttonClasses,
  cn,
} from "../components/ui"

const PLAN_LABELS: Record<string, string> = { free: "Gratis", pro: "Pro", team: "Team", enterprise: "Enterprise", pilot: "Piloto" }
const ROLE_LABELS: Record<string, string> = { workspace_owner: "Dueño", workspace_admin: "Administrador", member: "Miembro", guest: "Invitado" }
const ROLE_HINTS: Record<string, string> = {
  workspace_admin: "Invita personas y ve todos los tableros",
  member: "Crea tableros y trabaja en los suyos",
  guest: "Solo participa en tableros donde lo agreguen",
}

type LimitsInfo = { plan: string; limits: Record<string, number | null>; usage: { boards: number; members: number } }
type SettingsTab = "general" | "people" | "metrics"

const isUnlimited = (value: number | null | undefined) => value === null || value === undefined || !Number.isFinite(value) || value > 1e6

const UsageMeter = ({ label, used, max }: { label: string; used?: number; max: number | null | undefined }) => {
  const unlimited = isUnlimited(max)
  const ratio = unlimited || !max ? 0 : Math.min((used ?? 0) / max, 1)
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted tabular-nums">
          {used !== undefined ? `${used} de ` : "Hasta "}
          {unlimited ? "sin límite" : max}
        </span>
      </div>
      {used !== undefined && !unlimited && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className={cn("h-full rounded-full", ratio >= 1 ? "bg-danger" : "bg-brand")} style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
    </div>
  )
}

const Section = ({ title, description, children, className }: { title: string; description?: string; children: React.ReactNode; className?: string }) => (
  <section className={cn("grid gap-4 border-t border-line py-7 first:border-t-0 lg:grid-cols-[16rem_1fr] lg:gap-10", className)}>
    <div>
      <h2 className="text-sm font-semibold">{title}</h2>
      {description && <p className="mt-1 text-xs text-muted">{description}</p>}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
)

const WorkspaceSettingsPage: React.FC = () => {
  useDocumentTitle("Workspace")
  const navigate = useNavigate()
  const { activeWorkspace, refresh, workspaces, setActiveWorkspace } = useWorkspace()
  const { state: auth } = useAuth()
  const wsId = activeWorkspace?._id

  const [ws, setWs] = useState<Workspace | null>(null)
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  const [invitations, setInvitations] = useState<WorkspaceInvitation[]>([])
  const [limits, setLimits] = useState<LimitsInfo | null>(null)
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null)
  const [tab, setTab] = useState<SettingsTab>("general")

  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [savingInfo, setSavingInfo] = useState(false)

  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState("member")
  const [inviteLink, setInviteLink] = useState("")
  const [creatingInvite, setCreatingInvite] = useState(false)

  const [removing, setRemoving] = useState<WorkspaceMember | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const isOwner = ws?.callerRole === "workspace_owner"
  const isAdmin = isOwner || ws?.callerRole === "workspace_admin"
  const isPaid = ws ? ws.plan !== "free" : false
  const registrationOpen = useRegistrationOpen()
  const plansAvailable = registrationOpen === true && ws?.plan !== "pilot"

  const reloadWorkspace = useCallback(async () => {
    if (!wsId) return
    const [data, limitsInfo] = await Promise.all([workspaceAPI.get(wsId), workspaceAPI.getLimits(wsId).catch(() => null)])
    setWs(data)
    setLimits(limitsInfo)
    await refresh()
  }, [wsId, refresh])

  useEffect(() => {
    if (!wsId) return
    setWs(null)
    workspaceAPI.get(wsId).then((data) => {
      setWs(data)
      setName(data.name)
      setDescription(data.description ?? "")
    })
    workspaceAPI.getMembers(wsId).then(setMembers)
    workspaceAPI.getInvitations(wsId).then(setInvitations).catch(() => setInvitations([]))
    workspaceAPI.getLimits(wsId).then(setLimits).catch(() => setLimits(null))
  }, [wsId])

  useEffect(() => {
    if (wsId && tab === "metrics" && isPaid) workspaceAPI.getAnalytics(wsId).then(setAnalytics).catch(() => setAnalytics(null))
  }, [wsId, tab, isPaid])

  if (!wsId) return <PageLoader />
  if (!ws) return <PageLoader label="Cargando workspace" />

  const saveInfo = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return toast.error("El workspace necesita un nombre")
    setSavingInfo(true)
    try {
      const updated = await workspaceAPI.update(wsId, { name: name.trim(), description: description.trim() })
      setWs((prev) => (prev ? { ...prev, ...updated } : prev))
      await refresh()
      toast.success("Cambios guardados")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudieron guardar los cambios"))
    } finally {
      setSavingInfo(false)
    }
  }

  const createInvite = async (event: React.FormEvent) => {
    event.preventDefault()
    setCreatingInvite(true)
    try {
      const result = await workspaceAPI.createInvitation(wsId, { email: inviteEmail.trim() || undefined, role: inviteRole })
      setInviteLink(result.inviteLink)
      setInvitations((prev) => [result.invitation, ...prev])
      setInviteEmail("")
      toast.success("Enlace de invitación listo")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear la invitación"))
    } finally {
      setCreatingInvite(false)
    }
  }

  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Enlace copiado"))

  const changeRole = async (member: WorkspaceMember, role: string) => {
    try {
      await workspaceAPI.updateMemberRole(wsId, member.user._id, role)
      setMembers((prev) => prev.map((m) => (m._id === member._id ? { ...m, role: role as WorkspaceMember["role"] } : m)))
      toast.success(`${member.user.name} ahora es ${ROLE_LABELS[role].toLowerCase()}`)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo cambiar el rol"))
    }
  }

  const removeMember = async (member: WorkspaceMember) => {
    try {
      await workspaceAPI.removeMember(wsId, member.user._id)
      setMembers((prev) => prev.filter((m) => m._id !== member._id))
      void refresh()
      toast.success(`${member.user.name} salió del workspace`)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo quitar a la persona"))
      throw error
    }
  }

  const deleteWorkspace = async () => {
    try {
      await workspaceAPI.delete(wsId)
      const next = workspaces.find((w) => w._id !== wsId)
      if (next) setActiveWorkspace(next)
      await refresh()
      toast.success("Workspace eliminado")
      navigate("/dashboard")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar el workspace"))
      throw error
    }
  }

  const openBillingPortal = async () => {
    try {
      const res = await workspaceAPI.getBillingPortal(wsId)
      window.location.href = res.url
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo abrir la facturación"))
    }
  }

  const pendingInvitations = invitations.filter((inv) => inv.status === "pending" && new Date(inv.expiresAt).getTime() > Date.now())

  const revokeInvite = async (invitation: WorkspaceInvitation) => {
    try {
      await workspaceAPI.revokeInvitation(wsId, invitation._id)
      setInvitations((prev) => prev.map((item) => (item._id === invitation._id ? { ...item, status: "expired" } : item)))
      if (inviteLink.endsWith(invitation.token)) setInviteLink("")
      toast.success("Invitación anulada. Ese enlace ya no sirve.")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo anular la invitación"))
    }
  }

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader
        title={ws.name}
        description={
          <span className="inline-flex items-center gap-2">
            Plan {PLAN_LABELS[ws.plan] ?? ws.plan}
            {ws.callerRole && <Badge tone="outline">Tu rol: {ROLE_LABELS[ws.callerRole]}</Badge>}
          </span>
        }
        actions={
          isAdmin &&
          (ws.plan === "free" ? (
            plansAvailable && <Link to="/workspace/upgrade" className={buttonClasses("primary")}>
              Mejorar plan
            </Link>
          ) : (
            ws.stripeCustomerId && (
              <Button variant="secondary" onClick={openBillingPortal}>
                Facturación
              </Button>
            )
          ))
        }
      />

      <Tabs
        className="mt-6"
        label="Secciones del workspace"
        value={tab}
        onChange={setTab}
        items={[
          { value: "general", label: "General" },
          { value: "people", label: "Personas", count: members.length },
          { value: "metrics", label: "Métricas" },
        ]}
      />

      {tab === "general" && (
        <div>
          <Section title="Uso del plan" description="Los tableros personales no cuentan para el límite.">
            {limits ? (
              <div className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
                <UsageMeter label="Tableros compartidos" used={limits.usage.boards} max={limits.limits.maxBoards} />
                <UsageMeter label="Personas" used={limits.usage.members} max={limits.limits.maxMembers} />
                <UsageMeter label="Automatizaciones por tablero" max={limits.limits.maxAutomations} />
              </div>
            ) : (
              <Skeleton className="h-36" />
            )}
          </Section>

          {isOwner && plansAvailable && (
            <Section title="Plan y pago" description="Precios en pesos chilenos, IVA incluido. Se paga con Mercado Pago y se cancela cuando quieras.">
              <BillingSection workspace={ws} onChanged={reloadWorkspace} />
            </Section>
          )}

          {isAdmin && (
            <Section title="Datos del workspace">
              <form onSubmit={saveInfo} className="flex max-w-lg flex-col gap-4">
                <Field label="Nombre">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
                <Field label="Descripción" hint="Opcional">
                  {(props) => <Textarea {...props} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />}
                </Field>
                <Button type="submit" variant="secondary" loading={savingInfo} className="self-start">
                  Guardar cambios
                </Button>
              </form>
            </Section>
          )}

          {isOwner && (
            <Section title="Exportar datos" description="Descarga tableros y tareas en CSV para Excel o Google Sheets.">
              {isPaid ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" icon={<Download />} onClick={() => workspaceAPI.downloadExport(wsId, "boards").catch(() => toast.error("No se pudo exportar"))}>
                    Tableros
                  </Button>
                  <Button variant="secondary" icon={<Download />} onClick={() => workspaceAPI.downloadExport(wsId, "tasks").catch(() => toast.error("No se pudo exportar"))}>
                    Tareas
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  {plansAvailable ? (
                    <>
                      Disponible desde el plan Pro.{" "}
                      <Link to="/workspace/upgrade" className="font-medium text-ink underline underline-offset-2">
                        Ver planes
                      </Link>
                    </>
                  ) : (
                    "No está disponible en este espacio."
                  )}
                </p>
              )}
            </Section>
          )}

          {isOwner && (
            <Section title="Eliminar workspace" description="Los tableros no se borran: quedan fuera del workspace y siguen accesibles para sus miembros.">
              <Button variant="secondary" className="text-danger" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>
                Eliminar workspace
              </Button>
            </Section>
          )}
        </div>
      )}

      {tab === "people" && (
        <div>
          {isAdmin && (
            <Section title="Invitar" description="Genera un enlace. Si indicas un correo, solo esa persona podrá usarlo.">
              <form onSubmit={createInvite} className="flex flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="email"
                    aria-label="Correo de la persona (opcional)"
                    placeholder="correo@empresa.com (opcional)"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="flex-1"
                  />
                  <Select aria-label="Rol" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="sm:w-44">
                    <option value="member">Miembro</option>
                    <option value="workspace_admin">Administrador</option>
                    <option value="guest">Invitado</option>
                  </Select>
                  <Button type="submit" loading={creatingInvite}>
                    Crear enlace
                  </Button>
                </div>
                <p className="text-xs text-muted">{ROLE_HINTS[inviteRole]}. El enlace vence en 7 días.</p>
                {inviteLink && (
                  <div className="flex items-center gap-2 rounded-md border border-brand bg-brand-soft py-1.5 pr-1.5 pl-3">
                    <span className="min-w-0 flex-1 truncate text-xs">{inviteLink}</span>
                    <Button size="sm" variant="secondary" icon={<Copy />} onClick={() => copy(inviteLink)}>
                      Copiar
                    </Button>
                  </div>
                )}
              </form>
            </Section>
          )}

          <Section title="Miembros" description={limits && !isUnlimited(limits.limits.maxMembers) ? `${members.length} de ${limits.limits.maxMembers} en tu plan` : undefined}>
            <ul className="overflow-hidden rounded-lg border border-line bg-surface">
              {members.map((member) => {
                const isSelf = member.user._id === auth.user?.id
                const editable = isAdmin && !isSelf && member.role !== "workspace_owner"
                return (
                  <li key={member._id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                    <Avatar name={member.user.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {member.user.name} {isSelf && <span className="font-normal text-muted">(tú)</span>}
                      </p>
                      <p className="truncate text-xs text-muted">{member.user.email}</p>
                    </div>
                    <span className="text-xs text-muted">{ROLE_LABELS[member.role]}</span>
                    {editable ? (
                      <Menu
                        trigger={
                          <IconButton label={`Opciones de ${member.user.name}`} size="sm">
                            <MoreHorizontal />
                          </IconButton>
                        }
                      >
                        {isOwner && (
                          <>
                            <MenuLabel>Cambiar rol</MenuLabel>
                            {["workspace_admin", "member", "guest"].map((role) => (
                              <MenuItem key={role} onSelect={() => changeRole(member, role)}>
                                <span className={cn("flex-1", member.role === role && "font-medium")}>{ROLE_LABELS[role]}</span>
                              </MenuItem>
                            ))}
                            <MenuSeparator />
                          </>
                        )}
                        <MenuItem icon={<Trash2 />} danger onSelect={() => setRemoving(member)}>
                          Quitar del workspace
                        </MenuItem>
                      </Menu>
                    ) : (
                      <span className="w-7" />
                    )}
                  </li>
                )
              })}
            </ul>
          </Section>

          {isAdmin && pendingInvitations.length > 0 && (
            <Section title="Invitaciones pendientes">
              <ul className="overflow-hidden rounded-lg border border-line bg-surface">
                {pendingInvitations.map((invitation) => (
                  <li key={invitation._id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{invitation.email ?? "Enlace abierto (cualquiera con el enlace)"}</p>
                      <p className="text-xs text-muted">
                        {ROLE_LABELS[invitation.role] ?? invitation.role}, vence el{" "}
                        {new Date(invitation.expiresAt).toLocaleDateString("es", { day: "numeric", month: "short" })}
                      </p>
                    </div>
                    <IconButton label="Copiar enlace" size="sm" onClick={() => copy(`${window.location.origin}/invitations/${invitation.token}`)}>
                      <Copy />
                    </IconButton>
                    <IconButton label={`Anular la invitación de ${invitation.email ?? "enlace abierto"}`} size="sm" onClick={() => void revokeInvite(invitation)}>
                      <Trash2 />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}

      {tab === "metrics" && (
        <div className="py-7">
          {!isPaid ? (
            <EmptyState
              title="Métricas del equipo"
              action={
                isAdmin &&
                plansAvailable && (
                  <Link to="/workspace/upgrade" className={buttonClasses("primary", "sm")}>
                    Ver planes
                  </Link>
                )
              }
            >
              Tasa de cierre, tareas abiertas y actividad de todos los tableros del workspace.{plansAvailable ? " Disponible desde el plan Pro." : ""}
            </EmptyState>
          ) : !analytics ? (
            <Skeleton className="h-40" />
          ) : (
            <div className="flex flex-col gap-6">
              <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4">
                {[
                  { label: "Tareas", value: analytics.totalTasks },
                  { label: "Terminadas", value: analytics.totalCompletedTasks },
                  { label: "Tasa de cierre", value: `${analytics.completionRate} %` },
                  { label: "Eventos registrados", value: analytics.totalActivity },
                ].map((stat, index) => (
                  <div key={stat.label} className={cn("p-4", index > 0 && "border-l border-line", index === 2 && "max-sm:border-l-0 max-sm:border-t", index === 3 && "max-sm:border-t")}>
                    <dt className="text-xs text-muted">{stat.label}</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{stat.value}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <div className="flex justify-between text-xs text-muted">
                  <span>Progreso global</span>
                  <span className="tabular-nums">
                    {analytics.totalCompletedTasks} de {analytics.totalTasks}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken">
                  <div className="h-full rounded-full bg-ok" style={{ width: `${analytics.completionRate}%` }} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => (removing ? removeMember(removing) : undefined)}
        title={`¿Quitar a ${removing?.user.name ?? ""}?`}
        confirmLabel="Quitar del workspace"
        danger
      >
        Perderá acceso al workspace y a sus invitaciones. Los tableros donde ya participa no cambian.
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={deleteWorkspace}
        title={`¿Eliminar "${ws.name}"?`}
        confirmLabel="Eliminar workspace"
        danger
      >
        Se eliminarán sus miembros e invitaciones. Los tableros seguirán existiendo, pero fuera de este workspace.
      </ConfirmDialog>
    </PageContainer>
  )
}

export default WorkspaceSettingsPage
