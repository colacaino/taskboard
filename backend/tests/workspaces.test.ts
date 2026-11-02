import { describe, expect, it } from "vitest"
import { jsonToCsv } from "../src/utils/csvUtils"
import { api, createBoard, createUser, firstWorkspaceId } from "./helpers"

describe("workspaces", () => {
  it("un usuario puede tener varios workspaces", async () => {
    const owner = await createUser()
    await api().post("/api/workspaces").set(owner.auth).send({ name: "Cliente A" }).expect(201)
    await api().post("/api/workspaces").set(owner.auth).send({ name: "Cliente B" }).expect(201)
    const list = await api().get("/api/workspaces").set(owner.auth)
    expect(list.body).toHaveLength(3)
  })

  it("una invitación nominal solo la acepta ese correo", async () => {
    const owner = await createUser()
    const invited = await createUser()
    const other = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    const invitation = await api().post(`/api/workspaces/${workspaceId}/invitations`).set(owner.auth).send({ email: invited.email })

    await api().post(`/api/invitations/${invitation.body.token}/accept`).set(other.auth).expect(403)
    await api().post(`/api/invitations/${invitation.body.token}/accept`).set(invited.auth).expect(200)
  })

  it("no permite nombrar un segundo dueño ni degradar al dueño", async () => {
    const owner = await createUser()
    const member = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    const invitation = await api().post(`/api/workspaces/${workspaceId}/invitations`).set(owner.auth).send({})
    await api().post(`/api/invitations/${invitation.body.token}/accept`).set(member.auth).expect(200)

    await api().patch(`/api/workspaces/${workspaceId}/members/${member.id}/role`).set(owner.auth).send({ role: "workspace_owner" }).expect(400)
    await api().patch(`/api/workspaces/${workspaceId}/members/${owner.id}/role`).set(owner.auth).send({ role: "member" }).expect(400)
    await api().patch(`/api/workspaces/${workspaceId}/members/${member.id}/role`).set(owner.auth).send({ role: "workspace_admin" }).expect(200)
  })
})

describe("planes de pago", () => {
  it("exportación y métricas requieren un plan de pago, también en el backend", async () => {
    const owner = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    await api().get(`/api/workspaces/${workspaceId}/export?type=tasks`).set(owner.auth).expect(403)
    await api().get(`/api/workspaces/${workspaceId}/analytics`).set(owner.auth).expect(403)
  })

  it("el upgrade de prueba valida el plan y las métricas cuentan tareas reales", async () => {
    const owner = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    await api().post("/api/billing/mock-upgrade").set(owner.auth).send({ workspaceId, plan: "gratis-para-siempre" }).expect(400)
    await api().post("/api/billing/mock-upgrade").set(owner.auth).send({ workspaceId, plan: "pro" }).expect(200)

    const board = (await createBoard(owner.auth, { workspaceId })).body
    await api().post(`/api/tasks/board/${board._id}`).set(owner.auth).send({ title: "=HYPERLINK(\"http://x\")" }).expect(201)
    await api().post(`/api/tasks/board/${board._id}`).set(owner.auth).send({ title: "Otra" }).expect(201)

    const analytics = await api().get(`/api/workspaces/${workspaceId}/analytics`).set(owner.auth)
    expect(analytics.body.totalTasks).toBe(2)

    const csv = await api().get(`/api/workspaces/${workspaceId}/export?type=tasks`).set(owner.auth)
    expect(csv.status).toBe(200)
    expect(csv.text).toContain("'=HYPERLINK")
  })

  it("solo el dueño puede pagar el plan", async () => {
    const owner = await createUser()
    const stranger = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    await api().post("/api/billing/mock-upgrade").set(stranger.auth).send({ workspaceId, plan: "pro" }).expect(404)
  })
})

describe("csv", () => {
  it("neutraliza fórmulas y escapa comillas", () => {
    const csv = jsonToCsv([{ a: "=1+1", b: 'dijo "hola"', c: "@SUM(A1)" }])
    expect(csv.split("\n")[1]).toBe(`'=1+1,"dijo ""hola""",'@SUM(A1)`)
  })
})
