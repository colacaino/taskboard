import type React from "react"
import { useState } from "react"
import toast from "react-hot-toast"
import { AlertTriangle, Check, ChevronDown, Copy, MailCheck, MailWarning, OctagonX, RefreshCw, Send, Timer, Trash2, XCircle } from "lucide-react"
import { adminAPI, type AdminCapacity, type AdminCompany, type CompanyStatus } from "../../services/adminAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Badge, Button, ConfirmDialog, EmptyState, Field, FormError, Input, Modal, Select, Skeleton, cn } from "../ui"
import { formatBytes, shortDate } from "./adminFormat"
import { Meter } from "./Meter"

const DAY = 86_400_000
const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / DAY)
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / DAY)

const STATUS: Record<CompanyStatus, { label: string; tone: React.ComponentProps<typeof Badge>["tone"] }> = {
  pending: { label: "Invitada", tone: "brand" },
  expired: { label: "Invitación vencida", tone: "neutral" },
  revoked: { label: "Revocada", tone: "neutral" },
  active: { label: "En piloto", tone: "ok" },
  read_only: { label: "Solo lectura", tone: "attention" },
  closed: { label: "Espacio eliminado", tone: "neutral" },
}

interface Attention {
  key: string
  text: string
  severe?: boolean
}

const attentionItems = (companies: AdminCompany[], capacity: AdminCapacity | null): Attention[] => {
  const items: Attention[] = []
  const percent = (used: number | null, limit: number | null) => (used !== null && limit ? (used / limit) * 100 : 0)
  if (capacity) {
    const checks: Array<[string, number]> = [
      ["La base de datos", percent(capacity.database.usedBytes, capacity.database.limitBytes)],
      ["El almacenamiento de archivos", percent(capacity.files.usedBytes, capacity.files.limitBytes)],
      ["El cupo de correos de hoy", percent(capacity.emails.sentToday, capacity.emails.dailyLimit)],
    ]
    for (const [name, value] of checks) {
      if (value >= 70) items.push({ key: name, text: `${name} va en ${Math.round(value)} %.`, severe: value >= 90 })
    }
  }
  for (const company of companies) {
    const { companyName: name, status, pilotEndsAt, metrics } = company
    if (status === "pending") {
      const left = daysUntil(company.expiresAt)
      if (left <= 3) items.push({ key: `${company.id}-expira`, text: `La invitación de ${name} vence en ${left} ${left === 1 ? "día" : "días"} y nadie la ha aceptado.` })
    }
    if (status === "read_only" && pilotEndsAt) {
      const ago = daysSince(pilotEndsAt)
      items.push(
        ago >= 30
          ? { key: `${company.id}-fin`, text: `${name} lleva ${ago} días en solo lectura. Decide si extenderlo o hablar con la empresa.`, severe: true }
          : { key: `${company.id}-fin`, text: `El piloto de ${name} terminó hace ${ago} ${ago === 1 ? "día" : "días"}.` },
      )
    }
    if (status === "active" && pilotEndsAt && daysUntil(pilotEndsAt) <= 7) {
      items.push({ key: `${company.id}-termina`, text: `El piloto de ${name} termina en ${daysUntil(pilotEndsAt)} días.` })
    }
    if (status === "active" && metrics) {
      const since = metrics.lastActivityAt ?? company.acceptedAt
      if (since && daysSince(since) >= 7) items.push({ key: `${company.id}-quieta`, text: `${name} no tiene actividad hace ${daysSince(since)} días.` })
      if (metrics.members / company.maxMembers >= 0.9) items.push({ key: `${company.id}-personas`, text: `${name} usa ${metrics.members} de sus ${company.maxMembers} cupos de personas.` })
      if (metrics.storageBytes / (company.maxStorageMb * 1024 * 1024) >= 0.8) items.push({ key: `${company.id}-archivos`, text: `${name} se acerca a su límite de archivos.` })
    }
  }
  return items.sort((a, b) => Number(Boolean(b.severe)) - Number(Boolean(a.severe)))
}

const AttentionBand = ({ items }: { items: Attention[] }) =>
  items.length === 0 ? null : (
    <section aria-label="Requiere atención" className="rounded-lg bg-highlight-soft p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle aria-hidden className="size-4" />
        Requiere atención
      </h2>
      <ul className="mt-2 flex flex-col gap-1 text-sm">
        {items.map((item) => (
          <li key={item.key} className={cn(item.severe && "font-medium")}>
            {item.text}
          </li>
        ))}
      </ul>
    </section>
  )

const Trail = ({ company }: { company: AdminCompany }) => {
  const steps = [
    { label: "Invitada", at: company.invitedAt, done: true },
    { label: "Aceptó", at: company.acceptedAt, done: Boolean(company.acceptedAt) },
    { label: "Primer tablero", at: company.milestones?.firstBoardAt, done: Boolean(company.milestones?.firstBoardAt) },
    { label: "Primera evidencia", at: company.milestones?.firstEvidenceAt, done: Boolean(company.milestones?.firstEvidenceAt) },
    { label: "Siguió activa", at: null, done: Boolean(company.milestones?.returnedAfterWeek) },
  ]
  const latest = [...steps].reverse().find((step) => step.done)
  return (
    <span className="block">
    <ol className="flex items-center" aria-label={`Avance: ${steps.filter((step) => step.done).length} de ${steps.length} pasos`}>
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center" title={`${step.label}${step.at ? `: ${shortDate(step.at)}` : step.done ? "" : ": pendiente"}`}>
          {index > 0 && <span aria-hidden className={cn("h-0.5 w-3 sm:w-5", step.done ? "bg-brand" : "bg-line-strong")} />}
          <span
            className={cn(
              "flex size-[18px] items-center justify-center rounded-full border-2",
              step.done ? "border-brand bg-brand text-white dark:text-[#120c2e]" : "border-line-strong bg-surface",
            )}
          >
            {step.done && <Check aria-hidden className="size-3" strokeWidth={3} />}
            <span className="sr-only">
              {step.label}: {step.done ? "listo" : "pendiente"}
            </span>
          </span>
        </li>
      ))}
    </ol>
    <span aria-hidden className="mt-1 block truncate text-2xs text-faint">{latest?.label}</span>
    </span>
  )
}

const TrailDetail = ({ company }: { company: AdminCompany }) => (
  <ol className="flex flex-col gap-1.5 text-sm">
    {[
      { label: "Invitada", at: company.invitedAt },
      { label: "Aceptó la invitación", at: company.acceptedAt },
      { label: "Creó su primer tablero", at: company.milestones?.firstBoardAt },
      { label: "Subió su primera evidencia", at: company.milestones?.firstEvidenceAt },
    ].map((step) => (
      <li key={step.label} className="flex justify-between gap-4">
        <span className={step.at ? "" : "text-faint"}>{step.label}</span>
        <span className={step.at ? "text-muted" : "text-faint"}>{step.at ? shortDate(step.at) : "Pendiente"}</span>
      </li>
    ))}
    <li className="flex justify-between gap-4">
      <span className={company.milestones?.returnedAfterWeek ? "" : "text-faint"}>Siguió activa tras una semana</span>
      <span className={company.milestones?.returnedAfterWeek ? "text-muted" : "text-faint"}>{company.milestones?.returnedAfterWeek ? "Sí" : "Pendiente"}</span>
    </li>
  </ol>
)

export const LinkDialog = ({ result, onClose }: { result: { company: AdminCompany; link: string } | null; onClose: () => void }) => {
  const sent = result?.company.emailStatus === "sent"
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result?.link ?? "")
      toast.success("Enlace copiado")
    } catch {
      toast.error("No se pudo copiar. Selecciona el enlace y cópialo a mano.")
    }
  }
  return (
    <Modal
      open={Boolean(result)}
      onClose={onClose}
      title={sent ? "Invitación enviada" : "Copia el enlace para enviarlo"}
      footer={<Button onClick={onClose}>Listo</Button>}
    >
      <div className="flex flex-col gap-4">
        <p className={cn("flex items-start gap-2 rounded-md px-3 py-2 text-sm", sent ? "bg-ok-soft text-ok" : "bg-highlight-soft text-ink")}>
          {sent ? <MailCheck aria-hidden className="mt-0.5 size-4 shrink-0" /> : <MailWarning aria-hidden className="mt-0.5 size-4 shrink-0" />}
          {sent
            ? `El correo salió a ${result?.company.contactEmail}.`
            : `El correo no salió a ${result?.company.contactEmail}. Envía este enlace por WhatsApp o desde tu correo.`}
        </p>
        <Field label="Enlace de la invitación" hint="Se muestra una sola vez. Si lo pierdes, usa Reenviar invitación: crea uno nuevo y el anterior deja de servir.">
          {(props) => <Input {...props} readOnly value={result?.link ?? ""} onFocus={(event) => event.target.select()} />}
        </Field>
        <Button variant="secondary" icon={<Copy />} className="self-start" onClick={copy}>
          Copiar enlace
        </Button>
      </div>
    </Modal>
  )
}

const emptyInvite = { companyName: "", contactName: "", contactEmail: "", pilotDays: "90", maxMembers: "25", maxStorageMb: "1024" }

export const InviteCompanyModal = ({
  open,
  onClose,
  onInvited,
}: {
  open: boolean
  onClose: () => void
  onInvited: (result: { company: AdminCompany; link: string }) => void
}) => {
  const [form, setForm] = useState(emptyInvite)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof emptyInvite) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (form.companyName.trim().length < 2) return setError("Escribe el nombre de la empresa")
    if (!form.contactEmail.trim()) return setError("Escribe el correo de la persona que recibirá la invitación")
    setSaving(true)
    setError(null)
    try {
      const result = await adminAPI.inviteCompany({
        companyName: form.companyName.trim(),
        contactName: form.contactName.trim() || undefined,
        contactEmail: form.contactEmail.trim(),
        pilotDays: Number(form.pilotDays),
        maxMembers: Number(form.maxMembers),
        maxStorageMb: Number(form.maxStorageMb),
      })
      setForm(emptyInvite)
      onInvited(result)
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo enviar la invitación. Inténtalo de nuevo."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invitar empresa"
      description="El piloto parte cuando la empresa acepta. Quien recibe la invitación queda como dueño de su espacio y puede invitar a su equipo."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="invite-company-form" icon={<Send />} loading={saving}>
            Enviar invitación
          </Button>
        </>
      }
    >
      <form id="invite-company-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError>{error}</FormError>
        <Field label="Empresa">{(props) => <Input {...props} autoFocus maxLength={80} value={form.companyName} onChange={set("companyName")} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Correo del contacto" hint="Solo este correo podrá aceptarla">
            {(props) => <Input {...props} type="email" value={form.contactEmail} onChange={set("contactEmail")} />}
          </Field>
          <Field label="Nombre del contacto" hint="Opcional">
            {(props) => <Input {...props} maxLength={120} value={form.contactName} onChange={set("contactName")} />}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Duración">
            {(props) => (
              <Select {...props} value={form.pilotDays} onChange={set("pilotDays")}>
                <option value="30">30 días</option>
                <option value="60">60 días</option>
                <option value="90">90 días</option>
                <option value="180">180 días</option>
              </Select>
            )}
          </Field>
          <Field label="Máximo de personas">
            {(props) => <Input {...props} type="number" min={1} max={200} value={form.maxMembers} onChange={set("maxMembers")} />}
          </Field>
          <Field label="Archivos">
            {(props) => (
              <Select {...props} value={form.maxStorageMb} onChange={set("maxStorageMb")}>
                <option value="512">512 MB</option>
                <option value="1024">1 GB</option>
                <option value="2048">2 GB</option>
                <option value="5120">5 GB</option>
              </Select>
            )}
          </Field>
        </div>
      </form>
    </Modal>
  )
}

const ExtendModal = ({ company, onClose, onSaved }: { company: AdminCompany | null; onClose: () => void; onSaved: (company: AdminCompany) => void }) => {
  const [days, setDays] = useState("30")
  const [members, setMembers] = useState("")
  const [storage, setStorage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!company) return
    setSaving(true)
    setError(null)
    try {
      const updated = await adminAPI.updatePilot(company.id, {
        extendDays: Number(days),
        ...(members ? { maxMembers: Number(members) } : {}),
        ...(storage ? { maxStorageMb: Number(storage) } : {}),
      })
      setMembers("")
      setStorage("")
      onSaved(updated)
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo extender el piloto. Inténtalo de nuevo."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={Boolean(company)}
      onClose={onClose}
      size="sm"
      title={`Cambiar el piloto de ${company?.companyName ?? ""}`}
      description={company?.status === "read_only" ? "La empresa vuelve a poder escribir de inmediato." : "Los días se suman a la fecha de término actual."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="extend-pilot-form" loading={saving}>
            Guardar cambios
          </Button>
        </>
      }
    >
      <form id="extend-pilot-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label="Días adicionales">
          {(props) => (
            <Select {...props} value={days} onChange={(event) => setDays(event.target.value)}>
              {company?.status !== "read_only" && <option value="0">No extender</option>}
              <option value="14">14 días</option>
              <option value="30">30 días</option>
              <option value="60">60 días</option>
              <option value="90">90 días</option>
            </Select>
          )}
        </Field>
        <Field label="Máximo de personas" hint={`Ahora: ${company?.maxMembers ?? ""}. Déjalo vacío para no cambiarlo.`}>
          {(props) => <Input {...props} type="number" min={1} max={200} value={members} onChange={(event) => setMembers(event.target.value)} />}
        </Field>
        <Field label="Archivos" hint={`Ahora: ${company ? formatBytes(company.maxStorageMb * 1024 * 1024) : ""}.`}>
          {(props) => (
            <Select {...props} value={storage} onChange={(event) => setStorage(event.target.value)}>
              <option value="">No cambiar</option>
              <option value="512">512 MB</option>
              <option value="1024">1 GB</option>
              <option value="2048">2 GB</option>
              <option value="5120">5 GB</option>
            </Select>
          )}
        </Field>
      </form>
    </Modal>
  )
}

const DeleteCompanyModal = ({ company, onClose, onDeleted }: { company: AdminCompany | null; onClose: () => void; onDeleted: (company: AdminCompany) => void }) => {
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!company) return
    setSaving(true)
    setError(null)
    try {
      onDeleted(await adminAPI.deleteCompany(company.id, name))
      setName("")
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo eliminar la empresa. Inténtalo de nuevo."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={Boolean(company)}
      onClose={onClose}
      size="sm"
      title={`¿Eliminar ${company?.companyName ?? ""}?`}
      description="Se borrarán para siempre sus tableros, tareas, fotos, pizarras y actividad. Las cuentas de las personas se conservan. Esta acción no se puede deshacer."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="delete-company-form" variant="danger" loading={saving} disabled={name !== company?.companyName}>
            Eliminar empresa
          </Button>
        </>
      }
    >
      <form id="delete-company-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label={`Escribe ${company?.companyName ?? ""} para confirmar`}>{(props) => <Input {...props} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />}</Field>
      </form>
    </Modal>
  )
}

const remaining = (company: AdminCompany) => {
  if (company.status === "pending") {
    const days = daysUntil(company.expiresAt)
    return `Vence en ${days} ${days === 1 ? "día" : "días"}`
  }
  if (company.status === "active" && company.pilotEndsAt) {
    const days = daysUntil(company.pilotEndsAt)
    return `Quedan ${days} ${days === 1 ? "día" : "días"}`
  }
  if (company.status === "read_only" && company.pilotEndsAt) return `Terminó el ${shortDate(company.pilotEndsAt)}`
  return ""
}

const CompanyRow = ({
  company,
  expanded,
  onToggle,
  onResend,
  onRevoke,
  onExtend,
  onEnd,
  onDelete,
  busy,
}: {
  company: AdminCompany
  expanded: boolean
  onToggle: () => void
  onResend: () => void
  onRevoke: () => void
  onExtend: () => void
  onEnd: () => void
  onDelete: () => void
  busy: boolean
}) => {
  const status = STATUS[company.status]
  const { metrics } = company
  const panelId = `empresa-${company.id}`
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 text-left hover:bg-sunken/60 md:grid-cols-[minmax(0,1fr)_13rem_8.5rem_10.5rem_1rem]"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{company.companyName}</span>
          <span className="block truncate text-xs text-muted">{company.contactEmail}</span>
        </span>
        <span className="order-3 col-span-2 md:order-none md:col-span-1">
          <Trail company={company} />
        </span>
        <span className="hidden text-xs text-muted md:block">{metrics ? `${metrics.members} de ${company.maxMembers} personas` : ""}</span>
        <span className="flex flex-col items-end gap-0.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          <span className="text-2xs whitespace-nowrap text-faint">{remaining(company)}</span>
        </span>
        <ChevronDown aria-hidden className={cn("hidden size-4 text-faint transition-transform md:block", expanded && "rotate-180")} />
      </button>

      {expanded && (
        <div id={panelId} className="grid gap-6 border-t border-line bg-canvas/50 px-4 py-5 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            {metrics ? (
              <>
                <dl className="grid grid-cols-3 gap-4">
                  {[
                    { label: "Tableros", value: metrics.boards },
                    { label: "Tareas", value: metrics.tasks },
                    { label: "Evidencias", value: metrics.evidence },
                    { label: "Personas", value: metrics.members },
                    { label: "Activas en 7 días", value: metrics.activeMembers7d },
                  ].map((stat) => (
                    <div key={stat.label}>
                      <dd className="text-lg font-semibold tabular-nums">{stat.value}</dd>
                      <dt className="text-2xs text-muted">{stat.label}</dt>
                    </div>
                  ))}
                  <div>
                    <dd className="text-sm font-medium">{metrics.lastActivityAt ? shortDate(metrics.lastActivityAt) : "Sin registro"}</dd>
                    <dt className="mt-1 text-2xs text-muted">Última actividad</dt>
                  </div>
                </dl>
                <Meter label="Archivos" used={metrics.storageBytes} limit={company.maxStorageMb * 1024 * 1024} format={formatBytes} />
              </>
            ) : (
              <p className="text-sm text-muted">{company.status === "pending" ? "Las cifras de uso aparecen cuando la empresa acepta la invitación." : company.status === "closed" ? "La empresa eliminó su espacio. No quedan cifras que mostrar." : "Esta invitación ya no está vigente."}</p>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <TrailDetail company={company} />
            <div className="flex flex-wrap gap-2">
              {(company.status === "pending" || company.status === "expired") && (
                <Button variant="secondary" size="sm" icon={<RefreshCw />} loading={busy} onClick={onResend}>
                  Reenviar invitación
                </Button>
              )}
              {(company.status === "pending" || company.status === "expired") && (
                <Button variant="secondary" size="sm" icon={<XCircle />} className="text-danger" onClick={onRevoke}>
                  Revocar invitación
                </Button>
              )}
              {(company.status === "active" || company.status === "read_only") && (
                <Button variant="secondary" size="sm" icon={<Timer />} onClick={onExtend}>
                  Extender o cambiar cupos
                </Button>
              )}
              {company.status === "active" && (
                <Button variant="secondary" size="sm" icon={<OctagonX />} onClick={onEnd}>
                  Terminar piloto
                </Button>
              )}
              {(company.status === "active" || company.status === "read_only") && (
                <Button variant="secondary" size="sm" icon={<Trash2 />} className="text-danger" onClick={onDelete}>
                  Eliminar empresa
                </Button>
              )}
            </div>
            {company.status === "pending" && (
              <p className="text-2xs text-faint">
                {company.emailStatus === "sent" && company.emailSentAt ? `Correo enviado el ${shortDate(company.emailSentAt)}.` : "El correo no salió: envía el enlace por otro medio."}
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

export const CompaniesTab = ({
  companies,
  capacity,
  loading,
  onChanged,
  onInvite,
  onLink,
}: {
  companies: AdminCompany[]
  capacity: AdminCapacity | null
  loading: boolean
  onChanged: (company: AdminCompany) => void
  onInvite: () => void
  onLink: (result: { company: AdminCompany; link: string }) => void
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<AdminCompany | null>(null)
  const [extending, setExtending] = useState<AdminCompany | null>(null)
  const [ending, setEnding] = useState<AdminCompany | null>(null)
  const [deleting, setDeleting] = useState<AdminCompany | null>(null)

  const resend = async (company: AdminCompany) => {
    setBusyId(company.id)
    try {
      const result = await adminAPI.resendInvitation(company.id)
      onChanged(result.company)
      onLink(result)
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo reenviar la invitación. Inténtalo de nuevo."))
    } finally {
      setBusyId(null)
    }
  }

  const revoke = async (company: AdminCompany) => {
    try {
      onChanged(await adminAPI.revokeInvitation(company.id))
      toast.success("Invitación revocada")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo revocar la invitación. Inténtalo de nuevo."))
      throw err
    }
  }

  const endPilot = async (company: AdminCompany) => {
    try {
      onChanged(await adminAPI.updatePilot(company.id, { endNow: true }))
      toast.success("Piloto terminado")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo terminar el piloto. Inténtalo de nuevo."))
      throw err
    }
  }

  const attention = attentionItems(companies, capacity)

  return (
    <div className="mt-6 flex flex-col gap-5">
      <AttentionBand items={attention} />

      {loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </div>
      ) : companies.length === 0 ? (
        <EmptyState
          title="Invita a tu primera empresa"
          action={
            <Button icon={<Send />} onClick={onInvite}>
              Invitar empresa
            </Button>
          }
        >
          Le llegará un enlace para aceptar el piloto. Aquí verás cómo avanza, solo con cifras: nunca lo que hay dentro de sus tableros.
        </EmptyState>
      ) : (
        <ul aria-label="Empresas" className="rounded-lg border border-line bg-surface">
          {companies.map((company) => (
            <CompanyRow
              key={company.id}
              company={company}
              expanded={expandedId === company.id}
              onToggle={() => setExpandedId((current) => (current === company.id ? null : company.id))}
              onResend={() => void resend(company)}
              onRevoke={() => setRevoking(company)}
              onExtend={() => setExtending(company)}
              onEnd={() => setEnding(company)}
              onDelete={() => setDeleting(company)}
              busy={busyId === company.id}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        onConfirm={() => (revoking ? revoke(revoking) : undefined)}
        title={`¿Revocar la invitación de ${revoking?.companyName ?? ""}?`}
        confirmLabel="Revocar invitación"
        danger
      >
        El enlace dejará de funcionar. Si cambias de opinión, puedes crear una invitación nueva.
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(ending)}
        onClose={() => setEnding(null)}
        onConfirm={() => (ending ? endPilot(ending) : undefined)}
        title={`¿Terminar el piloto de ${ending?.companyName ?? ""}?`}
        confirmLabel="Terminar piloto"
      >
        La empresa queda en solo lectura desde ahora: podrá ver y descargar todo, pero no agregar ni cambiar información. No se borra nada, y puedes reabrirlo extendiéndolo.
      </ConfirmDialog>
      <DeleteCompanyModal
        company={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(company) => {
          setDeleting(null)
          onChanged(company)
          toast.success("Empresa eliminada")
        }}
      />
      <ExtendModal
        company={extending}
        onClose={() => setExtending(null)}
        onSaved={(company) => {
          setExtending(null)
          onChanged(company)
          toast.success("Piloto extendido")
        }}
      />
    </div>
  )
}
