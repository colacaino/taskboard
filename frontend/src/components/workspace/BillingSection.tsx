import { useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { AlertTriangle, CalendarClock, CreditCard, Sparkles } from "lucide-react"
import toast from "react-hot-toast"
import { workspaceAPI, type Workspace } from "../../services/workspaceAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { PLAN_PRICES_CLP, TRIAL_DAYS, formatCLP } from "../../constants/plans"
import { Button, ConfirmDialog, buttonClasses } from "../ui"

const PLAN_LABELS: Record<string, string> = { free: "Gratis", pro: "Pro", team: "Team", enterprise: "Enterprise" }
const longDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long" }) : "")

export const BillingSection = ({ workspace, onChanged }: { workspace: Workspace; onChanged: () => Promise<void> | void }) => {
  const [searchParams, setSearchParams] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const synced = useRef(false)

  useEffect(() => {
    if (searchParams.get("pago") !== "mercadopago" || synced.current) return
    synced.current = true
    workspaceAPI
      .syncMercadoPago(workspace._id)
      .then(async ({ workspace: updated }) => {
        if (updated?.billingStatus === "active") toast.success(`Listo, ya tienes el plan ${PLAN_LABELS[updated.plan]}`)
        else toast("Mercado Pago aún no confirma el pago. Te avisaremos por correo cuando esté listo.", { icon: "⏳" })
        await onChanged()
      })
      .catch((error: unknown) => toast.error(getApiErrorMessage(error, "No se pudo confirmar el pago todavía")))
      .finally(() =>
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev)
            next.delete("pago")
            return next
          },
          { replace: true },
        ),
      )
  }, [searchParams, setSearchParams, workspace._id, onChanged])

  const startTrial = async () => {
    setBusy(true)
    try {
      await workspaceAPI.startTrial(workspace._id)
      toast.success(`Tienes Pro gratis por ${TRIAL_DAYS} días`)
      await onChanged()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo iniciar la prueba"))
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    try {
      await workspaceAPI.cancelSubscription(workspace._id)
      toast.success("Suscripción cancelada")
      await onChanged()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo cancelar la suscripción"))
      throw error
    }
  }

  const price = workspace.plan === "pro" || workspace.plan === "team" ? formatCLP(PLAN_PRICES_CLP[workspace.plan]) : null
  const status = workspace.billingStatus
  const plansLink = (label: string, primary = false) => (
    <Link to="/workspace/upgrade" className={buttonClasses(primary ? "primary" : "secondary", "sm")}>
      {label}
    </Link>
  )

  let icon = <CreditCard className="size-4 text-brand-ink" aria-hidden />
  let text: React.ReactNode
  let actions: React.ReactNode = null

  if (status === "trialing") {
    icon = <Sparkles className="size-4 text-brand-ink" aria-hidden />
    text = (
      <>
        Prueba de Pro hasta el <strong>{longDate(workspace.trialEndsAt)}</strong>. No se cobra nada: si no te suscribes, el workspace vuelve solo al plan Gratis y no pierdes nada.
      </>
    )
    actions = plansLink("Suscribirme a Pro", true)
  } else if (status === "canceled" && workspace.plan !== "free") {
    icon = <CalendarClock className="size-4 text-muted" aria-hidden />
    text = (
      <>
        Suscripción cancelada. Mantienes el plan {PLAN_LABELS[workspace.plan]} hasta el <strong>{longDate(workspace.paidUntil)}</strong>, sin más cobros.
      </>
    )
    actions = plansLink("Volver a suscribirme")
  } else if (status === "past_due") {
    icon = <AlertTriangle className="size-4 text-danger" aria-hidden />
    text = <span className="text-danger">Mercado Pago no pudo cobrar el plan. Revisa tu tarjeta en Mercado Pago para que siga activo.</span>
    actions = (
      <Button size="sm" variant="secondary" onClick={() => setConfirmCancel(true)}>
        Cancelar suscripción
      </Button>
    )
  } else if (status === "active" && workspace.billingProvider === "mercadopago") {
    text = (
      <>
        Plan {PLAN_LABELS[workspace.plan]}: <strong>{price}</strong> al mes, IVA incluido, con Mercado Pago.
      </>
    )
    actions = (
      <Button size="sm" variant="secondary" onClick={() => setConfirmCancel(true)}>
        Cancelar suscripción
      </Button>
    )
  } else if (workspace.plan === "free") {
    text = workspace.trialUsedAt ? "Plan Gratis." : `Plan Gratis. Puedes probar Pro ${TRIAL_DAYS} días sin tarjeta, una vez por workspace.`
    actions = workspace.trialUsedAt ? (
      plansLink("Ver planes", true)
    ) : (
      <>
        <Button size="sm" icon={<Sparkles />} loading={busy} onClick={() => void startTrial()}>
          Probar Pro {TRIAL_DAYS} días gratis
        </Button>
        {plansLink("Ver planes")}
      </>
    )
  } else {
    text = `Plan ${PLAN_LABELS[workspace.plan]}.`
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <p className="flex gap-2.5 text-sm">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <span>{text}</span>
      </p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={cancel}
        title="¿Cancelar la suscripción?"
        confirmLabel="Cancelar suscripción"
        danger
      >
        No habrá más cobros. Conservas el plan hasta el fin del periodo que ya pagaste; después el workspace pasa al plan Gratis sin perder tableros ni tareas.
      </ConfirmDialog>
    </div>
  )
}
