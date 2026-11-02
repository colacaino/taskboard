import { createHmac, timingSafeEqual } from "crypto"
import { PLAN_NAMES, PRICES_CLP, webBase, type PaidPlan } from "./pricing"

const API = "https://api.mercadopago.com"

export const isMercadoPagoConfigured = () => Boolean(process.env.MP_ACCESS_TOKEN)

export type PreapprovalStatus = "pending" | "authorized" | "paused" | "cancelled"

export interface Preapproval {
  id: string
  status: PreapprovalStatus
  external_reference?: string
  payer_email?: string
  init_point?: string
  next_payment_date?: string
}

export class MercadoPagoError extends Error {}

const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  })
  const body = (await response.json().catch(() => ({}))) as T & { message?: string }
  if (!response.ok) throw new MercadoPagoError(`Mercado Pago respondió ${response.status}: ${body.message ?? "sin detalle"}`)
  return body
}

export const referenceFor = (workspaceId: string, plan: PaidPlan) => `${workspaceId}:${plan}`

export const parseReference = (reference?: string): { workspaceId: string; plan: PaidPlan } | null => {
  const [workspaceId, plan] = (reference ?? "").split(":")
  if (!/^[a-f0-9]{24}$/i.test(workspaceId ?? "") || !(plan === "pro" || plan === "team")) return null
  return { workspaceId, plan }
}

export const createPreapproval = (input: { workspaceId: string; workspaceName: string; plan: PaidPlan; payerEmail: string }) =>
  call<Preapproval>("/preapproval", {
    method: "POST",
    body: JSON.stringify({
      reason: `TaskBoard ${PLAN_NAMES[input.plan]} (${input.workspaceName})`.slice(0, 120),
      external_reference: referenceFor(input.workspaceId, input.plan),
      payer_email: input.payerEmail,
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: PRICES_CLP[input.plan], currency_id: "CLP" },
      back_url: `${webBase()}/workspace/settings?pago=mercadopago`,
      status: "pending",
    }),
  })

export const getPreapproval = (id: string) => call<Preapproval>(`/preapproval/${encodeURIComponent(id)}`)

export const cancelPreapproval = (id: string) =>
  call<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) })

export const validWebhookSignature = (signature: string | undefined, requestId: string | undefined, dataId: string) => {
  const secret = process.env.MP_WEBHOOK_SECRET
  if (!secret) return true
  if (!signature) return false
  const parts = Object.fromEntries(signature.split(",").map((part) => part.trim().split("=", 2) as [string, string]))
  if (!parts.ts || !parts.v1) return false
  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId
  let manifest = `id:${id};`
  if (requestId) manifest += `request-id:${requestId};`
  manifest += `ts:${parts.ts};`
  const expected = createHmac("sha256", secret).update(manifest).digest("hex")
  const a = Buffer.from(expected)
  const b = Buffer.from(parts.v1)
  return a.length === b.length && timingSafeEqual(a, b)
}
