import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { BoardActivity } from "../src/models/BoardActivity"
import { ClientLink } from "../src/models/ClientLink"
import { Notification } from "../src/models/Notification"
import { Task } from "../src/models/Task"
import { api, createBoard, createUser } from "./helpers"

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const member = await createUser({ name: "Lucía Paredes" })
  const board = await createBoard(owner.auth, { name: "Obra Las Lilas" })
  const boardId = board.body._id as string
  await api().post("/api/boards/join").set(member.auth).send({ boardId, password: "clave123" }).expect(200)
  const task = await api().post(`/api/tasks/board/${boardId}`).set(member.auth).send({ title: "Terminaciones depto 302", description: "Pintura y piso", priority: "medium", checklist: [{ label: "Pintura", done: true }] })
  const taskId = task.body._id as string
  await api().post(`/api/tasks/${taskId}/evidence`).set(member.auth).attach("file", PNG, { filename: "depto.png", contentType: "image/png" }).expect(201)
  const createLink = async (body: Record<string, unknown> = { clientName: "Inmobiliaria Pacífico" }) =>
    api().post(`/api/tasks/${taskId}/client-link`).set(owner.auth).send(body)
  const tokenOf = (url: string) => url.split("/aprobar/")[1]
  return { owner, member, boardId, taskId, createLink, tokenOf }
}

describe("aprobación del cliente desde un enlace", () => {
  it("solo el dueño o un supervisor genera el enlace; el código no queda guardado tal cual", async () => {
    const { member, taskId, createLink, tokenOf } = await setup()
    await api().post(`/api/tasks/${taskId}/client-link`).set(member.auth).send({ clientName: "Cliente" }).expect(403)
    await createLink({ clientName: "" }).then((res) => expect(res.status).toBe(400))

    const res = await createLink({ clientName: "Inmobiliaria Pacífico", days: 7 })
    expect(res.status).toBe(201)
    expect(res.body.url).toMatch(/\/aprobar\/[A-Za-z0-9_-]{32}$/)
    expect(res.body.task.clientReview).toMatchObject({ status: "pending", clientName: "Inmobiliaria Pacífico" })
    const days = (new Date(res.body.link.expiresAt).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.9)
    const stored = await ClientLink.findOne({ task: taskId })
    expect(stored?.tokenHash).not.toBe(tokenOf(res.body.url))
    expect(JSON.stringify(stored)).not.toContain(tokenOf(res.body.url))
  })

  it("el cliente ve solo esta tarea y su evidencia, sin correos del equipo, y cuenta las visitas", async () => {
    const { taskId, createLink, tokenOf } = await setup()
    const token = tokenOf((await createLink()).body.url)
    const view = await api().get(`/api/public/client-review/${token}`).expect(200)
    expect(view.body).toMatchObject({
      clientName: "Inmobiliaria Pacífico",
      requestedBy: "Andrea Ruiz",
      answered: false,
      board: { name: "Obra Las Lilas" },
      task: { title: "Terminaciones depto 302", checklist: [{ label: "Pintura", done: true }] },
    })
    expect(view.body.task.evidence[0]).toMatchObject({ name: "depto.png", uploadedBy: "Lucía Paredes" })
    expect(JSON.stringify(view.body)).not.toMatch(/@ejemplo\.com|_id|sha256/)
    expect((await ClientLink.findOne({ task: taskId }))?.views).toBe(1)
  })

  it("el cliente aprueba firmando con su nombre: queda en la tarea, en el historial y avisa al equipo; una sola respuesta", async () => {
    const { owner, boardId, taskId, createLink, tokenOf } = await setup()
    const token = tokenOf((await createLink()).body.url)
    const decide = (body: Record<string, unknown>) => api().post(`/api/public/client-review/${token}/decision`).send(body)

    expect((await decide({ decision: "approved", name: "" })).status).toBe(400)
    expect((await decide({ decision: "rejected", name: "Marta Soto", comment: "" })).body.error).toMatch(/qué hay que cambiar/)

    const res = await decide({ decision: "approved", name: "Marta Soto", comment: "Todo conforme" })
    expect(res.status).toBe(200)
    const task = await Task.findById(taskId)
    expect(task?.clientReview).toMatchObject({ status: "approved", decidedBy: "Marta Soto", comment: "Todo conforme", clientName: "Inmobiliaria Pacífico" })
    expect(await BoardActivity.findOne({ board: boardId, action: "task.client.approved" })).toMatchObject({ message: 'Marta Soto (cliente) aprobó la tarea "Terminaciones depto 302": Todo conforme' })
    expect(await Notification.findOne({ user: owner.id, title: "El cliente aprobó" })).toBeTruthy()

    expect((await ClientLink.findOne({ task: taskId }))?.decisionIp).toBeTruthy()
    expect(JSON.stringify(task?.toJSON())).not.toMatch(/decisionIp|userAgent/)

    expect((await decide({ decision: "rejected", name: "Marta Soto", comment: "Cambié de opinión" })).status).toBe(409)
    const again = await api().get(`/api/public/client-review/${token}`).expect(200)
    expect(again.body).toMatchObject({ answered: true, task: { clientReview: { status: "approved", decidedBy: "Marta Soto" } } })
  })

  it("un enlace anulado o vencido deja de funcionar, y uno inventado no existe", async () => {
    const { owner, taskId, createLink, tokenOf } = await setup()
    const first = await createLink()
    const token = tokenOf(first.body.url)
    await api().delete(`/api/tasks/${taskId}/client-links/${first.body.link._id}`).set(owner.auth).expect(200)
    await api().get(`/api/public/client-review/${token}`).expect(404)
    expect((await Task.findById(taskId))?.clientReview).toBeUndefined()

    const second = await createLink()
    await ClientLink.updateOne({ _id: second.body.link._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
    const expired = await api().get(`/api/public/client-review/${tokenOf(second.body.url)}`).expect(410)
    expect(expired.body.error).toMatch(/venció/)

    await api().get("/api/public/client-review/inventado-pero-largo-1234567890").expect(404)
    const list = await api().get(`/api/tasks/${taskId}/client-links`).set(owner.auth).expect(200)
    expect(list.body.map((link: { active: boolean }) => link.active)).toEqual([false, false])
  })

  it("un supervisor (no solo el dueño) puede enviar a aprobación", async () => {
    const { member, boardId, taskId } = await setup()
    await Board.updateOne({ _id: boardId }, { $set: { supervisors: [member.id] } })
    await api().post(`/api/tasks/${taskId}/client-link`).set(member.auth).send({ clientName: "Cliente final" }).expect(201)
  })
})
