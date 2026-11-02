import type React from "react"
import { useCallback, useEffect, useState } from "react"
import toast from "react-hot-toast"
import { BellRing, Building2, Gauge, KeyRound, Search, Send, Trash2, UserPlus, Users } from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { adminAPI, type AdminCapacity, type AdminCompany } from "../../services/adminAPI"
import type { AdminOverview, AdminUserDetail, User } from "../../types/Auth"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { PageContainer, PageHeader } from "../layout/AppShell"
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, Field, FormError, Input, Modal, Select, Skeleton, Tabs, Textarea, cn } from "../ui"
import { CompaniesTab, InviteCompanyModal, LinkDialog } from "./CompaniesTab"
import { PlatformTab } from "./PlatformTab"

type AdminTab = "companies" | "people" | "platform"

const emptyCreateForm = { name: "", email: "", password: "", role: "member" as "member" | "superadmin", occupation: "", organization: "" }

const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" }) : "—")

const CreateUserModal = ({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (user: User) => void }) => {
  const [form, setForm] = useState(emptyCreateForm)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof emptyCreateForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form.name.trim() || !form.email.trim()) return setError("Nombre y correo son obligatorios")
    if (form.password.length < 8) return setError("La contraseña temporal debe tener al menos 8 caracteres")
    setSaving(true)
    setError(null)
    try {
      const user = await adminAPI.createUser({
        ...form,
        userType: "other",
        occupation: form.occupation || undefined,
        organization: form.organization || undefined,
      })
      setForm(emptyCreateForm)
      onCreated(user)
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo crear el usuario"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo usuario"
      description="La cuenta queda verificada. Comparte la contraseña temporal por un canal seguro."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="create-user-form" loading={saving}>
            Crear usuario
          </Button>
        </>
      }
    >
      <form id="create-user-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre">{(props) => <Input {...props} autoFocus value={form.name} onChange={set("name")} />}</Field>
          <Field label="Correo">{(props) => <Input {...props} type="email" value={form.email} onChange={set("email")} />}</Field>
          <Field label="Contraseña temporal" hint="Mínimo 8 caracteres">
            {(props) => <Input {...props} value={form.password} onChange={set("password")} autoComplete="off" />}
          </Field>
          <Field label="Rol">
            {(props) => (
              <Select {...props} value={form.role} onChange={set("role")}>
                <option value="member">Usuario</option>
                <option value="superadmin">Superadministrador</option>
              </Select>
            )}
          </Field>
          <Field label="Ocupación" hint="Opcional">{(props) => <Input {...props} value={form.occupation} onChange={set("occupation")} />}</Field>
          <Field label="Organización" hint="Opcional">{(props) => <Input {...props} value={form.organization} onChange={set("organization")} />}</Field>
        </div>
      </form>
    </Modal>
  )
}

const BroadcastModal = ({ open, onClose, users }: { open: boolean; onClose: () => void; users: User[] }) => {
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [sendToAll, setSendToAll] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [sending, setSending] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !message.trim()) return toast.error("Escribe un título y un mensaje")
    if (!sendToAll && selected.length === 0) return toast.error("Elige al menos una persona")
    setSending(true)
    try {
      const result = await adminAPI.sendNotification({ title, message, sendToAll, userIds: sendToAll ? undefined : selected, kind: "admin" })
      toast.success(`Aviso enviado a ${result.count} personas`)
      setTitle("")
      setMessage("")
      setSelected([])
      onClose()
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo enviar el aviso"))
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Enviar aviso"
      description="Aparecerá en las notificaciones de cada persona."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            Cancelar
          </Button>
          <Button type="submit" form="broadcast-form" loading={sending}>
            Enviar aviso
          </Button>
        </>
      }
    >
      <form id="broadcast-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Título">{(props) => <Input {...props} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />}</Field>
        <Field label="Mensaje">{(props) => <Textarea {...props} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-medium">Destinatarios</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" className="accent-[var(--brand)]" checked={sendToAll} onChange={() => setSendToAll(true)} />
            Todas las cuentas activas
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" className="accent-[var(--brand)]" checked={!sendToAll} onChange={() => setSendToAll(false)} />
            Personas concretas
          </label>
          {!sendToAll && (
            <ul className="mt-1 max-h-48 overflow-y-auto rounded-md border border-line">
              {users.map((user) => (
                <li key={user.id}>
                  <label className="flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-sunken">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--brand)]"
                      checked={selected.includes(user.id)}
                      onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, user.id] : prev.filter((id) => id !== user.id)))}
                    />
                    <span className="flex-1 truncate">{user.name}</span>
                    <span className="truncate text-xs text-muted">{user.email}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      </form>
    </Modal>
  )
}

export const AdminPage: React.FC = () => {
  useDocumentTitle("Administración")
  const { state } = useAuth()
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ q: "", role: "", status: "" })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminUserDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [showBroadcast, setShowBroadcast] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [tab, setTab] = useState<AdminTab>("companies")
  const [companies, setCompanies] = useState<AdminCompany[]>([])
  const [companiesLoading, setCompaniesLoading] = useState(true)
  const [capacity, setCapacity] = useState<AdminCapacity | null>(null)
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [passwordLink, setPasswordLink] = useState<{ link: string; emailSent: boolean; email: string } | null>(null)
  const [linkResult, setLinkResult] = useState<{ company: AdminCompany; link: string } | null>(null)

  const loadOverview = useCallback(() => adminAPI.getOverview().then(setOverview).catch(() => undefined), [])

  const loadUsers = useCallback(async (nextFilters: typeof filters) => {
    try {
      const list = await adminAPI.listUsers(nextFilters)
      setUsers(list)
      setSelectedId((current) => (current && list.some((user) => user.id === current) ? current : (list[0]?.id ?? null)))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudieron cargar los usuarios"))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  useEffect(() => {
    adminAPI
      .listCompanies()
      .then(setCompanies)
      .catch((error: unknown) => toast.error(getApiErrorMessage(error, "No se pudieron cargar las empresas")))
      .finally(() => setCompaniesLoading(false))
    adminAPI.getCapacity().then(setCapacity).catch(() => undefined)
    adminAPI.getSettings().then((settings) => setRegistrationOpen(settings.registrationOpen)).catch(() => undefined)
  }, [])

  const replaceCompany = (company: AdminCompany) => setCompanies((prev) => prev.map((item) => (item.id === company.id ? company : item)))

  useEffect(() => {
    const timer = setTimeout(() => void loadUsers(filters), 250)
    return () => clearTimeout(timer)
  }, [filters, loadUsers])

  const loadDetail = useCallback(async (userId: string) => {
    setDetailLoading(true)
    try {
      setDetail(await adminAPI.getUserDetail(userId))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo cargar el detalle"))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId)
    else setDetail(null)
  }, [selectedId, loadDetail])

  const updateUser = async (userId: string, payload: { isActive?: boolean; isVerified?: boolean; role?: "member" | "superadmin" }, done: string) => {
    try {
      const updated = await adminAPI.updateUser(userId, payload)
      setUsers((prev) => prev.map((user) => (user.id === userId ? updated : user)))
      void loadDetail(userId)
      void loadOverview()
      toast.success(done)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo actualizar el usuario"))
    }
  }

  const sendPasswordLink = async (target: User) => {
    try {
      const result = await adminAPI.createPasswordLink(target.id)
      setPasswordLink({ ...result, email: target.email })
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear el enlace. Inténtalo de nuevo."))
    }
  }

  const deleteUser = async (userId: string) => {
    try {
      await adminAPI.deleteUser(userId)
      setUsers((prev) => prev.filter((user) => user.id !== userId))
      setSelectedId(null)
      void loadOverview()
      toast.success("Usuario eliminado")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar el usuario"))
      throw error
    }
  }

  const stats = overview
    ? [
        { label: "Usuarios", value: overview.totalUsers },
        { label: "Activos", value: overview.activeUsers },
        { label: "Verificados", value: overview.verifiedUsers },
        { label: "Tableros", value: overview.totalBoards },
        { label: "Tareas", value: overview.totalTasks },
        { label: "Avisos sin leer", value: overview.unreadNotifications },
      ]
    : []

  const user = detail?.user
  const isSelf = user?.id === state.user?.id

  return (
    <PageContainer className="max-w-7xl">
      <PageHeader
        title="Administración"
        description="Empresas, cuentas y capacidad de la plataforma. Aquí ves datos de uso, nunca el contenido de los tableros."
        actions={
          tab === "companies" ? (
            <Button icon={<Send />} onClick={() => setShowInvite(true)}>
              Invitar empresa
            </Button>
          ) : tab === "people" ? (
            <>
              <Button variant="secondary" icon={<BellRing />} onClick={() => setShowBroadcast(true)}>
                Enviar aviso
              </Button>
              <Button icon={<UserPlus />} onClick={() => setShowCreate(true)}>
                Nuevo usuario
              </Button>
            </>
          ) : undefined
        }
      />

      <Tabs
        className="mt-6"
        label="Secciones de administración"
        value={tab}
        onChange={setTab}
        items={[
          { value: "companies", label: "Empresas", icon: <Building2 />, count: companies.length },
          { value: "people", label: "Personas", icon: <Users />, count: overview?.totalUsers },
          { value: "platform", label: "Plataforma", icon: <Gauge /> },
        ]}
      />

      {tab === "companies" && (
        <CompaniesTab
          companies={companies}
          capacity={capacity}
          loading={companiesLoading}
          onChanged={replaceCompany}
          onInvite={() => setShowInvite(true)}
          onLink={setLinkResult}
        />
      )}

      {tab === "platform" && <PlatformTab capacity={capacity} registrationOpen={registrationOpen} onRegistrationChange={setRegistrationOpen} />}

      {tab === "people" && (
      <>
      <dl className="mt-6 grid grid-cols-3 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-6">
        {(stats.length ? stats : Array.from({ length: 6 }, (_, i) => ({ label: String(i), value: null }))).map((stat, index) => (
          <div key={stat.label} className={cn("p-4", index % 3 !== 0 && "border-l border-line", index >= 3 && "border-t border-line lg:border-t-0", index === 3 && "lg:border-l")}>
            {stat.value === null ? (
              <Skeleton className="h-10" />
            ) : (
              <>
                <dt className="text-xs text-muted">{stat.label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{stat.value}</dd>
              </>
            )}
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[22rem_1fr]">
        <section aria-label="Usuarios" className="flex flex-col gap-3">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
            <Input aria-label="Buscar usuarios" placeholder="Nombre, correo u organización" className="pl-8" value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} />
          </div>
          <div className="flex gap-2">
            <Select aria-label="Rol" className="flex-1" value={filters.role} onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value }))}>
              <option value="">Todos los roles</option>
              <option value="member">Usuarios</option>
              <option value="superadmin">Superadmins</option>
            </Select>
            <Select aria-label="Estado" className="flex-1" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
              <option value="">Cualquier estado</option>
              <option value="active">Activas</option>
              <option value="inactive">Desactivadas</option>
            </Select>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto rounded-lg border border-line bg-surface">
            {loading && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="m-2 h-11" />)}
            {!loading && users.length === 0 && <li className="px-4 py-8 text-center text-xs text-muted">Ningún usuario coincide con la búsqueda.</li>}
            {users.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => setSelectedId(item.id)}
                  aria-current={item.id === selectedId}
                  className={cn(
                    "relative flex w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0 hover:bg-sunken/60",
                    item.id === selectedId && "bg-sunken",
                  )}
                >
                  {item.id === selectedId && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-sm bg-brand" />}
                  <Avatar name={item.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.name}</span>
                    <span className="block truncate text-xs text-muted">{item.email}</span>
                  </span>
                  {item.isActive === false && <Badge tone="danger">Desactivada</Badge>}
                  {item.role === "superadmin" && <Badge tone="outline">Admin</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Detalle del usuario" className="min-w-0 rounded-lg border border-line bg-surface">
          {!selectedId ? (
            <EmptyState title="Elige una persona" className="m-6">
              Verás sus tableros, su actividad reciente y podrás cambiar su acceso.
            </EmptyState>
          ) : detailLoading && !detail ? (
            <div className="flex flex-col gap-3 p-6">
              <Skeleton className="h-10 w-64" />
              <Skeleton className="h-24" />
              <Skeleton className="h-40" />
            </div>
          ) : user && detail ? (
            <div className={cn("transition-opacity", detailLoading && "opacity-60")}>
              <header className="flex flex-wrap items-start gap-4 border-b border-line p-5">
                <Avatar name={user.name} />
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    {user.name}
                    {isSelf && <span className="text-xs font-normal text-muted">(tú)</span>}
                  </h2>
                  <p className="text-sm text-muted">{user.email}</p>
                  <p className="mt-1 text-xs text-faint">
                    {[user.occupation, user.organization].filter(Boolean).join(", ") || "Sin datos de perfil"}. Alta: {formatDate(user.createdAt)}. Último acceso:{" "}
                    {formatDate(user.lastLoginAt)}.
                  </p>
                </div>
                <Button variant="secondary" size="sm" icon={<KeyRound />} onClick={() => void sendPasswordLink(user)}>
                  Cambiar contraseña
                </Button>
                {!isSelf && (
                  <Button variant="secondary" size="sm" className="text-danger" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>
                    Eliminar
                  </Button>
                )}
              </header>

              <div className="grid gap-6 p-5 xl:grid-cols-2">
                <div className="flex flex-col gap-4">
                  <h3 className="text-sm font-semibold">Acceso</h3>
                  <label className="flex items-center justify-between gap-4 text-sm">
                    <span>
                      Cuenta activa
                      <span className="block text-xs text-muted">Si la desactivas, se cierran sus sesiones.</span>
                    </span>
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--brand)]"
                      checked={user.isActive !== false}
                      disabled={isSelf}
                      onChange={(e) => updateUser(user.id, { isActive: e.target.checked }, e.target.checked ? "Cuenta activada" : "Cuenta desactivada")}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 text-sm">
                    <span>Correo verificado</span>
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--brand)]"
                      checked={Boolean(user.isVerified)}
                      onChange={(e) => updateUser(user.id, { isVerified: e.target.checked }, "Verificación actualizada")}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 text-sm">
                    <span>Rol</span>
                    <Select
                      className="w-48"
                      value={user.role === "superadmin" ? "superadmin" : "member"}
                      disabled={isSelf}
                      onChange={(e) => updateUser(user.id, { role: e.target.value as "member" | "superadmin" }, "Rol actualizado")}
                    >
                      <option value="member">Usuario</option>
                      <option value="superadmin">Superadministrador</option>
                    </Select>
                  </label>
                  <dl className="mt-2 grid grid-cols-3 gap-3 text-center">
                    {[
                      { label: "Tableros", value: detail.stats.boards },
                      { label: "Tareas", value: detail.stats.tasks },
                      { label: "Sin leer", value: detail.stats.unreadNotifications },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-md bg-sunken py-2.5">
                        <dd className="text-base font-semibold tabular-nums">{stat.value}</dd>
                        <dt className="text-2xs text-muted">{stat.label}</dt>
                      </div>
                    ))}
                  </dl>
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold">Tableros</h3>
                  {detail.boards.length === 0 ? (
                    <p className="text-xs text-muted">No participa en ningún tablero.</p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
                      {detail.boards.map((board) => (
                        <li key={board.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                          <span className="min-w-0 flex-1 truncate text-muted">
                            {board.privacy === "private" ? "Tablero personal" : board.boardType === "supervised" ? "Tablero supervisado" : "Tablero de equipo"}
                          </span>
                          {board.isOwner && <Badge tone="outline">Dueño</Badge>}
                          {board.isSupervisor && <Badge tone="outline">Supervisor</Badge>}
                          <span className="text-2xs text-faint tabular-nums">{board.memberCount} pers.</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="border-t border-line p-5">
                <h3 className="mb-3 text-sm font-semibold">Actividad reciente</h3>
                {detail.activity.length === 0 ? (
                  <p className="text-xs text-muted">Sin actividad registrada.</p>
                ) : (
                  <ol className="flex flex-col gap-2.5">
                    {detail.activity.map((item) => (
                      <li key={item.id} className="flex gap-3 text-sm">
                        <span className="w-24 shrink-0 text-2xs text-faint tabular-nums">
                          {new Date(item.createdAt).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <span className="min-w-0 text-muted">{item.action}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
      </>
      )}

      <InviteCompanyModal
        open={showInvite}
        onClose={() => setShowInvite(false)}
        onInvited={(result) => {
          setShowInvite(false)
          setCompanies((prev) => [result.company, ...prev])
          setLinkResult(result)
        }}
      />
      <LinkDialog result={linkResult} onClose={() => setLinkResult(null)} />
      <Modal
        open={Boolean(passwordLink)}
        onClose={() => setPasswordLink(null)}
        title="Enlace para cambiar la contraseña"
        description={passwordLink?.emailSent ? `El correo salió a ${passwordLink.email}. Vence en 1 hora.` : `El correo no salió a ${passwordLink?.email ?? ""}. Envía este enlace por otro medio; vence en 1 hora.`}
        footer={<Button onClick={() => setPasswordLink(null)}>Listo</Button>}
      >
        <Field label="Enlace">{(props) => <Input {...props} readOnly value={passwordLink?.link ?? ""} onFocus={(event) => event.target.select()} />}</Field>
      </Modal>

      <CreateUserModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(created) => {
          setShowCreate(false)
          setUsers((prev) => [created, ...prev])
          setSelectedId(created.id)
          void loadOverview()
          toast.success("Usuario creado")
        }}
      />
      <BroadcastModal open={showBroadcast} onClose={() => setShowBroadcast(false)} users={users} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => (user ? deleteUser(user.id) : undefined)}
        title={`¿Eliminar la cuenta de ${user?.name ?? ""}?`}
        confirmLabel="Eliminar cuenta"
        danger
      >
        Se borrará la cuenta y sus notificaciones, y saldrá de todos los tableros. Esta acción no se puede deshacer.
      </ConfirmDialog>
    </PageContainer>
  )
}
