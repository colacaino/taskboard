import React, { useState } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import { Check } from "lucide-react"
import toast from "react-hot-toast"
import { workspaceAPI } from "../services/workspaceAPI"
import { useRegistrationOpen } from "../services/publicConfig"
import { useWorkspace } from "../contexts/WorkspaceContext"
import { getApiErrorMessage } from "../utils/httpError"
import { useDocumentTitle } from "../utils/useDocumentTitle"
import { PLANS, SALES_EMAIL, TRIAL_DAYS, type Plan } from "../constants/plans"
import { PageContainer, PageHeader } from "../components/layout/AppShell"
import { Button, PageLoader, cn } from "../components/ui"

const RANK: Record<Plan["key"], number> = { free: 0, pro: 1, team: 2, enterprise: 3 }

const UpgradePage: React.FC = () => {
  useDocumentTitle("Planes")
  const navigate = useNavigate()
  const { activeWorkspace, refresh } = useWorkspace()
  const [loading, setLoading] = useState<string | null>(null)
  const registrationOpen = useRegistrationOpen()

  if (registrationOpen === false || activeWorkspace?.plan === "pilot") return <Navigate to="/workspace/settings" replace />
  if (!activeWorkspace || registrationOpen === null) return <PageLoader />

  const current = activeWorkspace.plan
  const canManage = activeWorkspace.callerRole === "workspace_owner"
  const trialing = activeWorkspace.billingStatus === "trialing"
  const canTrial = canManage && current === "free" && !activeWorkspace.trialUsedAt

  const startTrial = async () => {
    setLoading("trial")
    try {
      await workspaceAPI.startTrial(activeWorkspace._id)
      await refresh()
      toast.success(`Tienes Pro gratis por ${TRIAL_DAYS} días`)
      navigate("/workspace/settings")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo iniciar la prueba"))
    } finally {
      setLoading(null)
    }
  }

  const choose = async (plan: Plan) => {
    setLoading(plan.key)
    try {
      const res = await workspaceAPI.createSubscription(activeWorkspace._id, plan.key)
      if (res.url.includes("mock_plan=")) {
        await workspaceAPI.mockUpgrade(activeWorkspace._id, plan.key)
        await refresh()
        toast.success(`Plan cambiado a ${plan.name} (modo desarrollo)`)
        navigate("/workspace/settings")
        return
      }
      window.location.href = res.url
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo iniciar el pago"))
    } finally {
      setLoading(null)
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Planes"
        description={
          <>
            Para <span className="font-medium text-ink">{activeWorkspace.name}</span>. Se cobra por workspace, no por persona.
          </>
        }
      />

      {canTrial && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-deep px-5 py-4 text-on-deep">
          <p className="text-sm">
            <strong className="font-semibold">Prueba Pro {TRIAL_DAYS} días gratis.</strong> <span className="text-on-deep-muted">Sin tarjeta: al terminar vuelves al plan Gratis si no te suscribes.</span>
          </p>
          <Button variant="secondary" loading={loading === "trial"} disabled={Boolean(loading)} onClick={() => void startTrial()}>
            Empezar la prueba
          </Button>
        </div>
      )}

      {!canManage && (
        <p className="mt-6 rounded-md border border-line bg-surface px-4 py-3 text-sm text-muted">
          Solo el dueño del workspace puede cambiar el plan. Pídeselo si necesitas más espacio.
        </p>
      )}

      <div className="mt-8 grid overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan, index) => {
          const isCurrent = plan.key === current && !trialing
          const isDowngrade = RANK[plan.key] < RANK[current] && !(trialing && plan.key === "free")
          return (
            <div
              key={plan.key}
              className={cn(
                "relative flex flex-col border-line p-5",
                index > 0 && "border-t sm:border-t-0 sm:border-l",
                index === 2 && "sm:border-t sm:border-l-0 lg:border-t-0 lg:border-l",
                isCurrent && "bg-sunken/60",
              )}
            >
              {plan.highlighted && !isCurrent && <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-brand" />}
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">{plan.name}</h2>
                {isCurrent && <span className="text-2xs text-muted">Tu plan actual</span>}
                {trialing && plan.key === current && <span className="text-2xs text-muted">En prueba</span>}
              </div>
              <p className="mt-3">
                <span className="text-xl font-semibold">{plan.price}</span>
                {plan.period && <span className="ml-1.5 text-xs text-muted">{plan.period}</span>}
              </p>
              <p className="mt-1 min-h-8 text-xs text-muted">{plan.summary}</p>

              <div className="mt-4">
                {plan.key === "enterprise" ? (
                  <a href={`mailto:${SALES_EMAIL}?subject=Plan%20Enterprise`} className="inline-flex h-9 w-full items-center justify-center rounded-md border border-line-strong text-sm font-medium hover:bg-sunken">
                    Hablar con ventas
                  </a>
                ) : (
                  <Button
                    className="w-full"
                    variant={plan.highlighted ? "primary" : "secondary"}
                    disabled={!canManage || isCurrent || isDowngrade || plan.key === "free" || Boolean(loading)}
                    loading={loading === plan.key}
                    onClick={() => choose(plan)}
                  >
                    {isCurrent ? "Plan actual" : isDowngrade || plan.key === "free" ? "Incluido" : trialing && plan.key === current ? `Suscribirme a ${plan.name}` : `Cambiar a ${plan.name}`}
                  </Button>
                )}
              </div>

              <ul className="mt-5 flex flex-col gap-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-muted" />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      <p className="mt-4 text-xs text-muted">
        Precios en pesos chilenos, IVA incluido. El cobro es mensual con Mercado Pago y puedes cancelar desde{" "}
        <Link to="/workspace/settings" className="underline underline-offset-2">
          la configuración del workspace
        </Link>
        .
      </p>
    </PageContainer>
  )
}

export default UpgradePage
