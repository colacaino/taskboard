import type { Request, Response } from "express"
import { Workspace } from "../models/Workspace"
import { createCheckoutSession, generateBillingPortalUrl, isStripeConfigured, handleStripeWebhook } from "../utils/stripeService"
import { PLAN_LIMITS } from "../utils/planLimits"
import { BillingError, applyPreapproval, startTrial } from "../utils/billing"
import { cancelPreapproval, createPreapproval, getPreapproval, isMercadoPagoConfigured, MercadoPagoError, validWebhookSignature } from "../utils/mercadoPago"
import { PRICES_CLP, TRIAL_DAYS, type PaidPlan } from "../utils/pricing"
import { isDevelopmentEnv } from "../utils/env"
import { isRegistrationOpen } from "../utils/registration"
import Stripe from "stripe"

const plansUnavailable = async (res: Response): Promise<boolean> => {
    if (await isRegistrationOpen()) return false
    res.status(403).json({ error: "Los planes no están disponibles durante el piloto." })
    return true
}

const uid = (req: Request): string => req.userId as string

export const createSubscription = async (req: Request, res: Response): Promise<void> => {
    try {
        if (await plansUnavailable(res)) return
        const { workspaceId, targetPlan } = req.body
        const userId = uid(req)

        if (!["pro", "team"].includes(targetPlan)) {
            res.status(400).json({ error: "Plan inválido" })
            return
        }

        const workspace = await Workspace.findOne({ _id: workspaceId, owner: userId })
        if (!workspace) {
            res.status(404).json({ error: "Workspace no encontrado o no eres el owner" })
            return
        }

        const user = await (await import("../models/User")).User.findById(userId)
        if (!user) { res.status(404).json({ error: "Usuario no encontrado" }); return }

        if (isMercadoPagoConfigured()) {
            if (workspace.billingProvider === "mercadopago" && ["active", "past_due"].includes(workspace.billingStatus ?? "")) {
                res.status(409).json({ error: "Este workspace ya tiene una suscripción. Para cambiar de plan, cancélala y suscríbete al nuevo: lo pagado se mantiene hasta el fin del periodo." })
                return
            }
            const preapproval = await createPreapproval({ workspaceId: String(workspace._id), workspaceName: workspace.name, plan: targetPlan, payerEmail: user.email })
            workspace.mpPreapprovalId = preapproval.id
            await workspace.save()
            res.status(200).json({ url: preapproval.init_point, provider: "mercadopago" })
            return
        }

        const session = await createCheckoutSession(workspaceId, targetPlan, user.email)

        res.status(200).json({ url: session.url })
    } catch (error: any) {
        if (error instanceof MercadoPagoError) {
            console.error("Mercado Pago:", error.message)
            res.status(502).json({ error: "Mercado Pago no respondió. Inténtalo de nuevo en unos minutos." })
            return
        }
        console.error("Error creating subscription:", error)
        res.status(500).json({ error: "Error interno al procesar el pago" })
    }
}

export const getBillingPortal = async (req: Request, res: Response): Promise<void> => {
    try {
        const { workspaceId } = req.params
        const userId = uid(req)

        const workspace = await Workspace.findOne({ _id: workspaceId, owner: userId })
        if (!workspace) {
            res.status(404).json({ error: "Workspace no encontrado o no eres el owner" })
            return
        }

        if (!workspace.stripeCustomerId) {
            res.status(400).json({ error: "No hay información de facturación activa para este workspace" })
            return
        }

        const session = await generateBillingPortalUrl(workspace.stripeCustomerId)
        res.status(200).json({ url: session.url })
    } catch (error: any) {
        console.error("Error creating portal:", error)
        res.status(500).json({ error: "Error interno" })
    }
}

export const mockUpgrade = async (req: Request, res: Response): Promise<void> => {
    try {
        if (isStripeConfigured || isMercadoPagoConfigured() || !isDevelopmentEnv()) {
            res.status(404).json({ error: "No disponible" })
            return
        }

        const { workspaceId, plan } = req.body
        if (!["free", "pro", "team", "enterprise"].includes(plan)) {
            res.status(400).json({ error: "Plan inválido" })
            return
        }
        const userId = uid(req)

        const workspace = await Workspace.findOne({ _id: workspaceId, owner: userId })
        if (!workspace) {
            res.status(404).json({ error: "Workspace no encontrado o no eres el owner" })
            return
        }

        workspace.plan = plan
        workspace.planLimits = PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS] || PLAN_LIMITS.free
        workspace.billingStatus = plan === "free" ? undefined : "active"
        workspace.trialEndsAt = undefined
        await workspace.save()

        res.status(200).json({ message: "Workspace actualizado (Mock)", workspace })
    } catch (error) {
        res.status(500).json({ error: "Error en mock upgrade" })
    }
}

export const handleWebhook = async (req: Request, res: Response): Promise<void> => {
    const signature = req.headers["stripe-signature"]
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

    if (!isStripeConfigured || !webhookSecret) {
        res.status(400).send("Stripe no está configurado")
        return
    }

    let event: Stripe.Event
    try {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string)
        event = stripe.webhooks.constructEvent(
            req.body,
            signature as string,
            webhookSecret
        )
    } catch (err: any) {
        console.error(`⚠️  Webhook signature verification failed.`, err.message)
        res.status(400).send("Webhook signature verification failed")
        return
    }

    try {
        await handleStripeWebhook(event)
        res.json({ received: true })
    } catch (err: any) {
        console.error("Webhook processing error:", err)
        res.status(500).send("Internal Webhook Error")
    }
}

const ownedWorkspace = async (req: Request, res: Response, workspaceId: unknown) => {
    if (typeof workspaceId !== "string" || !/^[a-f0-9]{24}$/i.test(workspaceId)) {
        res.status(400).json({ error: "Workspace inválido" })
        return null
    }
    const workspace = await Workspace.findOne({ _id: workspaceId, owner: uid(req) })
    if (!workspace) res.status(404).json({ error: "Workspace no encontrado o no eres el owner" })
    return workspace
}

export const getPlans = (_req: Request, res: Response): void => {
    res.json({
        currency: "CLP",
        taxIncluded: true,
        prices: PRICES_CLP,
        trialDays: TRIAL_DAYS,
        provider: isMercadoPagoConfigured() ? "mercadopago" : isStripeConfigured ? "stripe" : "demo",
    })
}

export const startProTrial = async (req: Request, res: Response): Promise<void> => {
    try {
        if (await plansUnavailable(res)) return
        const workspace = await ownedWorkspace(req, res, req.body?.workspaceId)
        if (!workspace) return
        res.json({ workspace: await startTrial(workspace) })
    } catch (error) {
        if (error instanceof BillingError) {
            res.status(error.status).json({ error: error.message })
            return
        }
        console.error("Error al iniciar la prueba:", error)
        res.status(500).json({ error: "Error interno" })
    }
}

export const cancelSubscription = async (req: Request, res: Response): Promise<void> => {
    try {
        const workspace = await ownedWorkspace(req, res, req.body?.workspaceId)
        if (!workspace) return
        if (workspace.billingProvider !== "mercadopago" || !workspace.mpPreapprovalId || !["active", "past_due"].includes(workspace.billingStatus ?? "")) {
            res.status(400).json({ error: "Este workspace no tiene una suscripción activa con Mercado Pago." })
            return
        }
        const updated = await applyPreapproval(await cancelPreapproval(workspace.mpPreapprovalId))
        res.json({ workspace: updated })
    } catch (error) {
        console.error("Error al cancelar la suscripción:", error)
        res.status(error instanceof MercadoPagoError ? 502 : 500).json({ error: "No se pudo cancelar. Inténtalo de nuevo en unos minutos." })
    }
}

export const syncMercadoPago = async (req: Request, res: Response): Promise<void> => {
    try {
        const workspace = await ownedWorkspace(req, res, req.body?.workspaceId)
        if (!workspace) return
        if (!isMercadoPagoConfigured() || !workspace.mpPreapprovalId) {
            res.json({ workspace })
            return
        }
        res.json({ workspace: (await applyPreapproval(await getPreapproval(workspace.mpPreapprovalId))) ?? workspace })
    } catch (error) {
        console.error("Error al consultar Mercado Pago:", error)
        res.status(error instanceof MercadoPagoError ? 502 : 500).json({ error: "No se pudo confirmar el pago todavía." })
    }
}

export const mercadoPagoWebhook = async (req: Request, res: Response): Promise<void> => {
    const type = String(req.query.type ?? req.query.topic ?? req.body?.type ?? "")
    const dataId = String(req.query["data.id"] ?? req.body?.data?.id ?? req.query.id ?? "")
    if (!isMercadoPagoConfigured()) {
        res.status(404).json({ error: "No disponible" })
        return
    }
    if (!dataId || !validWebhookSignature(req.get("x-signature"), req.get("x-request-id"), dataId)) {
        res.status(401).json({ error: "Firma inválida" })
        return
    }
    if (type !== "subscription_preapproval" && type !== "preapproval") {
        res.sendStatus(200)
        return
    }
    try {
        await applyPreapproval(await getPreapproval(dataId))
        res.sendStatus(200)
    } catch (error) {
        console.error("Error al procesar el aviso de Mercado Pago:", error)
        res.sendStatus(500)
    }
}
