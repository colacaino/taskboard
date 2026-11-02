import { User } from "../models/User"
import { Workspace, type IWorkspace } from "../models/Workspace"
import type { Preapproval } from "./mercadoPago"
import { parseReference } from "./mercadoPago"
import { PLAN_LIMITS } from "./planLimits"
import { PLAN_NAMES, PRICES_CLP, TRIAL_DAYS, TRIAL_REMINDER_DAYS, formatCLP, webBase } from "./pricing"
import { sendEmail } from "./sendEmail"
import logger from "./logger"

const DAY = 86_400_000

const longDate = (date: Date) => date.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })

const emailOwner = async (workspace: IWorkspace, subject: string, message: string) => {
  try {
    const owner = await User.findById(workspace.owner).select("email name").lean()
    if (!owner) return
    await sendEmail({ email: owner.email, subject, message: `Hola ${owner.name.split(" ")[0]}:\n\n${message}` })
  } catch (error) {
    logger.error("No se pudo enviar el correo de facturación", error)
  }
}

const plansLink = () => `${webBase()}/workspace/upgrade`

export class BillingError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export const startTrial = async (workspace: IWorkspace) => {
  if (workspace.trialUsedAt) throw new BillingError(409, "Este workspace ya usó su prueba de Pro.")
  if (workspace.plan !== "free") throw new BillingError(409, "La prueba es para workspaces en el plan Gratis.")
  const now = new Date()
  workspace.plan = "pro"
  workspace.planLimits = PLAN_LIMITS.pro
  workspace.billingStatus = "trialing"
  workspace.trialUsedAt = now
  workspace.trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY)
  workspace.trialReminderSentAt = undefined
  await workspace.save()
  await emailOwner(
    workspace,
    "Tu prueba de Pro comenzó",
    `${workspace.name} tiene el plan Pro gratis hasta el ${longDate(workspace.trialEndsAt)}. No pedimos tarjeta: si no te suscribes, el workspace vuelve solo al plan Gratis y no pierdes nada.\n\nPara seguir con Pro (${formatCLP(PRICES_CLP.pro)} al mes, IVA incluido): ${plansLink()}`,
  )
  return workspace
}

export const applyPreapproval = async (preapproval: Preapproval) => {
  const reference = parseReference(preapproval.external_reference)
  if (!reference) return null
  const workspace = await Workspace.findById(reference.workspaceId)
  if (!workspace) return null
  if (workspace.mpPreapprovalId && workspace.mpPreapprovalId !== preapproval.id) return workspace

  const before = workspace.billingStatus
  workspace.mpPreapprovalId = preapproval.id
  workspace.billingProvider = "mercadopago"

  if (preapproval.status === "authorized") {
    workspace.plan = reference.plan
    workspace.planLimits = PLAN_LIMITS[reference.plan]
    workspace.billingStatus = "active"
    workspace.trialEndsAt = undefined
    workspace.paidUntil = undefined
    await workspace.save()
    if (before !== "active")
      await emailOwner(
        workspace,
        `Suscripción a ${PLAN_NAMES[reference.plan]} activa`,
        `Listo: ${workspace.name} ya tiene el plan ${PLAN_NAMES[reference.plan]}. Mercado Pago cobrará ${formatCLP(PRICES_CLP[reference.plan])} al mes (IVA incluido) a la tarjeta que registraste.\n\nPuedes cancelar cuando quieras desde la configuración del workspace: ${webBase()}/workspace/settings`,
      )
  } else if (preapproval.status === "paused") {
    workspace.billingStatus = "past_due"
    await workspace.save()
    if (before !== "past_due")
      await emailOwner(
        workspace,
        "Hay un problema con el pago de tu plan",
        `Mercado Pago pausó la suscripción de ${workspace.name}. Suele pasar cuando la tarjeta venció o no tuvo saldo. Revisa tu medio de pago en Mercado Pago para que el plan siga activo.`,
      )
  } else if (preapproval.status === "cancelled") {
    if (before === "canceled") return workspace
    const next = preapproval.next_payment_date ? new Date(preapproval.next_payment_date) : null
    workspace.billingStatus = "canceled"
    workspace.paidUntil = next && next.getTime() > Date.now() ? next : new Date()
    await workspace.save()
    await emailOwner(
      workspace,
      "Cancelaste tu suscripción",
      `La suscripción de ${workspace.name} quedó cancelada y no habrá más cobros. Conservas el plan ${PLAN_NAMES[workspace.plan]} hasta el ${longDate(workspace.paidUntil)}; después el workspace pasa al plan Gratis sin perder tableros ni tareas.\n\nSi cambias de opinión: ${plansLink()}`,
    )
  } else {
    await workspace.save()
  }
  return workspace
}

const downgrade = async (workspace: IWorkspace) => {
  workspace.plan = "free"
  workspace.planLimits = PLAN_LIMITS.free
  workspace.billingStatus = undefined
  workspace.trialEndsAt = undefined
  workspace.paidUntil = undefined
  await workspace.save()
}

export const runBillingJobs = async (now = new Date()) => {
  const summary = { reminded: 0, trialsEnded: 0, downgraded: 0 }

  const ending = await Workspace.find({
    billingStatus: "trialing",
    trialEndsAt: { $gt: now, $lte: new Date(now.getTime() + TRIAL_REMINDER_DAYS * DAY) },
    trialReminderSentAt: { $exists: false },
  })
  for (const workspace of ending) {
    workspace.trialReminderSentAt = now
    await workspace.save()
    const days = Math.max(1, Math.ceil((workspace.trialEndsAt!.getTime() - now.getTime()) / DAY))
    await emailOwner(
      workspace,
      days === 1 ? "Tu prueba de Pro termina mañana" : `Tu prueba de Pro termina en ${days} días`,
      `La prueba de Pro de ${workspace.name} termina el ${longDate(workspace.trialEndsAt!)}. Si quieres seguir con Pro (${formatCLP(PRICES_CLP.pro)} al mes, IVA incluido), suscríbete aquí: ${plansLink()}\n\nSi no haces nada, el workspace vuelve al plan Gratis y todo lo que creaste se mantiene.`,
    )
    summary.reminded += 1
  }

  const expiredTrials = await Workspace.find({ billingStatus: "trialing", trialEndsAt: { $lte: now } })
  for (const workspace of expiredTrials) {
    await downgrade(workspace)
    await emailOwner(
      workspace,
      "Terminó tu prueba de Pro",
      `${workspace.name} volvió al plan Gratis. Tus tableros, tareas y evidencias siguen ahí; solo aplican otra vez los límites del plan Gratis.\n\nPara volver a Pro: ${plansLink()}`,
    )
    summary.trialsEnded += 1
  }

  const finished = await Workspace.find({ billingStatus: "canceled", plan: { $ne: "free" }, paidUntil: { $lte: now } })
  for (const workspace of finished) {
    await downgrade(workspace)
    await emailOwner(workspace, "Tu workspace pasó al plan Gratis", `Terminó el periodo pagado de ${workspace.name}. Todo lo que creaste se mantiene. Para volver a un plan pagado: ${plansLink()}`)
    summary.downgraded += 1
  }

  return summary
}

export const scheduleBillingJobs = () => {
  const run = () => runBillingJobs().catch((error) => logger.error("Error en las tareas de facturación", error))
  setTimeout(run, 30_000).unref()
  setInterval(run, 60 * 60_000).unref()
}
