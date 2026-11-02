import Stripe from "stripe"
import { Workspace } from "../models/Workspace"
import { PLAN_LIMITS } from "./planLimits"

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || ""
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173"

export const isStripeConfigured = Boolean(STRIPE_SECRET_KEY)

const stripe = isStripeConfigured
    ? new Stripe(STRIPE_SECRET_KEY)
    : null

const planForPrice = (priceId?: string): "pro" | "team" | "enterprise" | undefined => {
    if (!priceId) return undefined
    if (priceId === process.env.STRIPE_PRICE_PRO) return "pro"
    if (priceId === process.env.STRIPE_PRICE_TEAM) return "team"
    if (priceId === process.env.STRIPE_PRICE_ENTERPRISE) return "enterprise"
    return undefined
}

export const createCheckoutSession = async (
    workspaceId: string,
    plan: "pro" | "team" | "enterprise",
    customerEmail: string,
): Promise<{ url: string }> => {
    if (!stripe) {
        console.warn("[stripeService] STRIPE_SECRET_KEY not configured. Using Mock Checkout.")

        return {
            url: `${FRONTEND_URL}/workspace/settings?upgrade_success=true&mock_plan=${plan}`,
        }
    }

    const priceMap: Record<string, string> = {
        pro: process.env.STRIPE_PRICE_PRO || "",
        team: process.env.STRIPE_PRICE_TEAM || "",
        enterprise: process.env.STRIPE_PRICE_ENTERPRISE || "",
    }

    const priceId = priceMap[plan]
    if (!priceId) throw new Error(`Falta configurar STRIPE_PRICE_${plan.toUpperCase()} para cobrar este plan`)

    const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        mode: "subscription",
        customer_email: customerEmail,
        line_items: [
            {
                price: priceId,
                quantity: 1,
            },
        ],
        success_url: `${FRONTEND_URL}/workspace/settings?upgrade_success=true&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${FRONTEND_URL}/workspace/settings?upgrade_canceled=true`,
        client_reference_id: workspaceId,
        metadata: {
            workspaceId,
            plan,
        },
    })

    return { url: session.url! }
}

export const generateBillingPortalUrl = async (customerId: string): Promise<{ url: string }> => {
    if (!stripe) {
        return { url: `${FRONTEND_URL}/workspace/settings?mock_portal=true` }
    }

    const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${FRONTEND_URL}/workspace/settings`,
    })

    return { url: session.url }
}

export const handleStripeWebhook = async (event: Stripe.Event) => {
    switch (event.type) {
        case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session
            const workspaceId = session.client_reference_id
            const plan = session.metadata?.plan as "pro" | "team" | "enterprise"
            const customerId = session.customer as string
            const subscriptionId = session.subscription as string

            if (workspaceId && plan) {
                await Workspace.findByIdAndUpdate(workspaceId, {
                    plan,
                    planLimits: PLAN_LIMITS[plan] || PLAN_LIMITS.free,
                    stripeCustomerId: customerId,
                    stripeSubscriptionId: subscriptionId,
                    billingStatus: "active",
                })
                console.log(`[stripeService] Workspace ${workspaceId} upgraded to ${plan}`)
            }
            break
        }
        case "customer.subscription.deleted":
        case "customer.subscription.updated": {
            const subscription = event.data.object as Stripe.Subscription
            const status = subscription.status

            let billingStatus: "active" | "past_due" | "canceled" | "unpaid" = "active"
            if (status === "canceled") billingStatus = "canceled"
            if (status === "unpaid") billingStatus = "unpaid"
            if (status === "past_due") billingStatus = "past_due"

            if (status === "canceled") {
                await Workspace.findOneAndUpdate(
                    { stripeSubscriptionId: subscription.id },
                    {
                        plan: "free",
                        planLimits: PLAN_LIMITS.free,
                        billingStatus,
                        $unset: { stripeSubscriptionId: "", stripePriceId: "" }
                    }
                )
            } else {
                const priceId = subscription.items?.data?.[0]?.price?.id
                const plan = planForPrice(priceId)
                await Workspace.findOneAndUpdate(
                    { stripeSubscriptionId: subscription.id },
                    plan
                        ? { billingStatus, plan, planLimits: PLAN_LIMITS[plan], stripePriceId: priceId }
                        : { billingStatus }
                )
            }
            break
        }
    }
}
