import { createHmac } from "crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../src/utils/sendEmail", () => ({ sendEmail: vi.fn(async () => true), emailQuotaIsTight: vi.fn(async () => false) }))

import { User } from "../src/models/User"
import { Workspace } from "../src/models/Workspace"
import { runBillingJobs } from "../src/utils/billing"
import { emailNotification } from "../src/utils/notifyUsers"
import { sendEmail } from "../src/utils/sendEmail"
import { api, createUser, firstWorkspaceId } from "./helpers"

const DAY = 86_400_000
const sent = () => vi.mocked(sendEmail).mock.calls.map(([options]) => options)

const fakeMercadoPago = () => {
  const store = new Map<string, Record<string, unknown>>()
  const requests: { method: string; url: string; body?: Record<string, unknown> }[] = []
  let counter = 0
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined
      const method = init.method ?? "GET"
      requests.push({ method, url, body })
      const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } })
      if (method === "POST" && url.endsWith("/preapproval")) {
        const id = `pre${++counter}`
        const preapproval = { id, ...body, init_point: `https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=${id}`, next_payment_date: new Date(Date.now() + 30 * DAY).toISOString() }
        store.set(id, preapproval)
        return json(preapproval, 201)
      }
      const id = decodeURIComponent(url.split("/preapproval/")[1] ?? "")
      const preapproval = store.get(id)
      if (!preapproval) return json({ message: "not found" }, 404)
      if (method === "PUT") Object.assign(preapproval, body)
      return json(preapproval)
    }),
  )
  return { store, requests }
}

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const workspaceId = await firstWorkspaceId(owner.auth)
  return { owner, workspaceId }
}

beforeEach(() => vi.mocked(sendEmail).mockClear())
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.MP_ACCESS_TOKEN
  delete process.env.MP_WEBHOOK_SECRET
})

describe("precios y prueba de Pro", () => {
  it("publica los precios en pesos con IVA incluido", async () => {
    const res = await api().get("/api/billing/plans").expect(200)
    expect(res.body).toMatchObject({ currency: "CLP", taxIncluded: true, prices: { pro: 9990, team: 24990 }, trialDays: 14, provider: "demo" })
  })

  it("la prueba de Pro dura 14 días, no pide tarjeta, se usa una sola vez y solo la inicia el dueño", async () => {
    const { owner, workspaceId } = await setup()
    const other = await createUser()
    await api().post("/api/billing/trial").set(other.auth).send({ workspaceId }).expect(404)

    const res = await api().post("/api/billing/trial").set(owner.auth).send({ workspaceId }).expect(200)
    expect(res.body.workspace).toMatchObject({ plan: "pro", billingStatus: "trialing" })
    const days = (new Date(res.body.workspace.trialEndsAt).getTime() - Date.now()) / DAY
    expect(days).toBeGreaterThan(13.9)
    expect(sent()[0]).toMatchObject({ subject: "Tu prueba de Pro comenzó" })

    await Workspace.updateOne({ _id: workspaceId }, { plan: "free", $unset: { billingStatus: "" } })
    await api().post("/api/billing/trial").set(owner.auth).send({ workspaceId }).expect(409)
  })

  it("avisa 3 días antes, una sola vez, y al terminar vuelve al plan Gratis", async () => {
    const { owner, workspaceId } = await setup()
    await api().post("/api/billing/trial").set(owner.auth).send({ workspaceId }).expect(200)
    vi.mocked(sendEmail).mockClear()

    expect(await runBillingJobs(new Date(Date.now() + 5 * DAY))).toMatchObject({ reminded: 0 })
    expect(await runBillingJobs(new Date(Date.now() + 12 * DAY))).toMatchObject({ reminded: 1, trialsEnded: 0 })
    expect(sent()[0].subject).toBe("Tu prueba de Pro termina en 2 días")
    expect(await runBillingJobs(new Date(Date.now() + 12.5 * DAY))).toMatchObject({ reminded: 0 })

    expect(await runBillingJobs(new Date(Date.now() + 15 * DAY))).toMatchObject({ trialsEnded: 1 })
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "free" })
    expect(sent().at(-1)?.subject).toBe("Terminó tu prueba de Pro")
  })
})

describe("suscripción con Mercado Pago", () => {
  it("crea la suscripción en pesos y, al confirmar el pago, activa el plan y avisa por correo", async () => {
    process.env.MP_ACCESS_TOKEN = "TEST-token"
    const mp = fakeMercadoPago()
    const { owner, workspaceId } = await setup()

    expect((await api().get("/api/billing/plans")).body.provider).toBe("mercadopago")
    await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "enterprise" }).expect(400)
    const res = await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "pro" }).expect(200)
    expect(res.body).toMatchObject({ provider: "mercadopago", url: expect.stringContaining("mercadopago.cl") })
    expect(mp.requests[0].body).toMatchObject({
      external_reference: `${workspaceId}:pro`,
      status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: 9990, currency_id: "CLP" },
    })
    await api().post("/api/billing/mock-upgrade").set(owner.auth).send({ workspaceId, plan: "team" }).expect(404)

    await api().post("/api/billing/mercadopago/sync").set(owner.auth).send({ workspaceId }).expect(200)
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "free" })

    mp.store.get("pre1")!.status = "authorized"
    await api().post("/api/billing/mercadopago/webhook?type=subscription_preapproval&data.id=pre1").send({ type: "subscription_preapproval", data: { id: "pre1" } }).expect(200)
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "pro", billingStatus: "active", billingProvider: "mercadopago", mpPreapprovalId: "pre1" })
    expect(sent().filter((email) => email.subject === "Suscripción a Pro activa")).toHaveLength(1)

    await api().post("/api/billing/mercadopago/webhook?type=subscription_preapproval&data.id=pre1").send({}).expect(200)
    expect(sent().filter((email) => email.subject === "Suscripción a Pro activa")).toHaveLength(1)

    await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "team" }).expect(409)
  })

  it("al cancelar no hay más cobros, el plan dura hasta lo pagado y después pasa a Gratis", async () => {
    process.env.MP_ACCESS_TOKEN = "TEST-token"
    const mp = fakeMercadoPago()
    const { owner, workspaceId } = await setup()
    await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "team" }).expect(200)
    mp.store.get("pre1")!.status = "authorized"
    await api().post("/api/billing/mercadopago/sync").set(owner.auth).send({ workspaceId }).expect(200)

    const res = await api().post("/api/billing/cancel").set(owner.auth).send({ workspaceId }).expect(200)
    expect(mp.requests.at(-1)).toMatchObject({ method: "PUT", body: { status: "cancelled" } })
    expect(res.body.workspace).toMatchObject({ plan: "team", billingStatus: "canceled" })
    expect(sent().at(-1)?.subject).toBe("Cancelaste tu suscripción")

    expect(await runBillingJobs(new Date(Date.now() + 10 * DAY))).toMatchObject({ downgraded: 0 })
    expect(await runBillingJobs(new Date(Date.now() + 31 * DAY))).toMatchObject({ downgraded: 1 })
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "free" })
  })

  it("rechaza avisos con firma inválida cuando hay clave secreta, y acepta los firmados", async () => {
    process.env.MP_ACCESS_TOKEN = "TEST-token"
    process.env.MP_WEBHOOK_SECRET = "secreto"
    const mp = fakeMercadoPago()
    const { owner, workspaceId } = await setup()
    await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "pro" }).expect(200)
    mp.store.get("pre1")!.status = "authorized"

    const url = "/api/billing/mercadopago/webhook?type=subscription_preapproval&data.id=pre1"
    await api().post(url).send({}).expect(401)
    await api().post(url).set("x-signature", "ts=1,v1=abc").set("x-request-id", "req-1").send({}).expect(401)
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "free" })

    const v1 = createHmac("sha256", "secreto").update("id:pre1;request-id:req-1;ts:1700000000;").digest("hex")
    await api().post(url).set("x-signature", `ts=1700000000,v1=${v1}`).set("x-request-id", "req-1").send({}).expect(200)
    expect(await Workspace.findById(workspaceId).lean()).toMatchObject({ plan: "pro" })
  })
})

describe("avisos por correo", () => {
  it("llegan si la persona no está conectada, como máximo uno cada 15 minutos, y se pueden desactivar", async () => {
    const { owner } = await setup()
    const notify = (title: string) => emailNotification({ userId: owner.id, title, message: "Lucía pidió revisión de \"Soldar baranda\"." })

    await notify("Revisión pendiente")
    await notify("Otra revisión pendiente")
    expect(sent().map((email) => email.subject)).toEqual(["Revisión pendiente"])
    expect(sent()[0].message).toContain("/account")

    await User.updateOne({ _id: owner.id }, { lastNotificationEmailAt: new Date(Date.now() - 16 * 60_000) })
    await notify("Tarea aprobada")
    expect(sent()).toHaveLength(2)

    await api().patch("/api/account/me").set(owner.auth).send({ emailNotifications: false }).expect(200)
    await User.updateOne({ _id: owner.id }, { $unset: { lastNotificationEmailAt: "" } })
    await notify("Tarea rechazada")
    expect(sent()).toHaveLength(2)
    expect((await api().get("/api/account/me").set(owner.auth)).body.emailNotifications).toBe(false)
  })
})
