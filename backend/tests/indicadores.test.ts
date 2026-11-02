import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { BoardActivity } from "../src/models/BoardActivity"
import { Task } from "../src/models/Task"
import { api, createBoard, createUser } from "./helpers"

const DAY = 86_400_000

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const member = await createUser({ name: "Lucía Paredes" })
  const helper = await createUser({ name: "Bruno Díaz" })
  const board = await createBoard(owner.auth, { name: "Obra Las Lilas" })
  const boardId = board.body._id as string
  for (const person of [member, helper]) await api().post("/api/boards/join").set(person.auth).send({ boardId, password: "clave123" }).expect(200)
  const create = async (title: string, body: Record<string, unknown> = {}) =>
    (await api().post(`/api/tasks/board/${boardId}`).set(owner.auth).send({ title, description: "", priority: "medium", ...body })).body._id as string
  const move = (taskId: string, status: string) => api().put(`/api/tasks/${taskId}`).set(owner.auth).send({ status }).expect(200)
  const insights = async () => (await api().get(`/api/boards/${boardId}/insights`).set(owner.auth).expect(200)).body
  const age = async (taskId: string, days: number) => {
    const past = new Date(Date.now() - days * DAY)
    await Task.collection.updateOne({ _id: new Task.base.Types.ObjectId(taskId) }, { $set: { createdAt: past } })
    await BoardActivity.collection.updateMany({ entityId: taskId }, { $set: { createdAt: past } })
  }
  return { owner, member, helper, boardId, create, move, insights, age }
}

describe("indicadores del tablero", () => {
  it("solo quien participa en el tablero los ve", async () => {
    const { boardId } = await setup()
    const outsider = await createUser()
    await api().get(`/api/boards/${boardId}/insights`).set(outsider.auth).expect(403)
  })

  it("cuenta lo creado y lo terminado por semana, y el tiempo de entrega desde que se creó hasta que llegó a listo", async () => {
    const { create, move, insights, age } = await setup()
    const first = await create("Instalar enchufes")
    await age(first, 4)
    await move(first, "done")
    await create("Pintar fachada")

    const data = await insights()
    expect(data.flow.weeks).toHaveLength(8)
    expect(data.flow.weeks[7]).toMatchObject({ finished: 1 })
    expect(data.flow.weeks.reduce((sum: number, week: { created: number }) => sum + week.created, 0)).toBe(2)
    expect(data.flow.finished30).toBe(1)
    expect(data.flow.leadTimeDays).toBeGreaterThan(3.9)
    expect(data.flow.leadTimeDays).toBeLessThan(4.1)
    expect(data.totals).toMatchObject({ tasks: 2, open: 1, done: 1 })
  })

  it("marca como cuello de botella la columna donde las tareas llevan días detenidas", async () => {
    const { create, move, insights, age } = await setup()
    for (const title of ["Revisar planos", "Comprar cerámica"]) {
      const id = await create(title)
      await move(id, "doing")
      await age(id, title === "Revisar planos" ? 6 : 4)
    }
    await create("Llamar al cliente")

    const data = await insights()
    expect(data.bottleneck).toBe("doing")
    const doing = data.columns.find((column: { key: string }) => column.key === "doing")
    expect(doing).toMatchObject({ count: 2, medianDays: 5 })
    expect(doing.oldest[0]).toMatchObject({ title: "Revisar planos", days: 6 })
    expect(data.columns.find((column: { key: string }) => column.key === "todo").medianDays).toBeLessThan(1)
  })

  it("mide cuánto tarda la revisión y cuántas se rechazan", async () => {
    const { owner, create, insights } = await setup()
    const first = await create("Soldar baranda")
    const second = await create("Sellar ventanas")
    for (const id of [first, second]) await api().post(`/api/tasks/${id}/review`).set(owner.auth).expect(200)
    await api().post(`/api/tasks/${first}/approve`).set(owner.auth).expect(200)
    await api().post(`/api/tasks/${second}/reject`).set(owner.auth).expect(200)
    const third = await create("Cambiar chapa")
    await api().post(`/api/tasks/${third}/review`).set(owner.auth).expect(200)

    const data = await insights()
    expect(data.review).toMatchObject({ approved: 1, rejected: 1, rejectionRate: 0.5, waitingCount: 1 })
    expect(data.review.medianHours).toBeLessThan(1)
    expect(data.review.waiting[0]).toMatchObject({ title: "Cambiar chapa" })
  })

  it("muestra la carga de cada persona en orden alfabético, sin contar quién terminó más", async () => {
    const { member, helper, create, move, insights } = await setup()
    const yesterday = new Date(Date.now() - DAY).toISOString()
    await create("Tarea vencida", { assignees: [member.id], dueDate: yesterday })
    await create("Tarea al día", { assignees: [member.id, helper.id] })
    await move(await create("Tarea lista", { assignees: [helper.id] }), "done")
    await create("Sin responsable")

    const data = await insights()
    expect(data.workload.map((person: { name: string }) => person.name)).toEqual(["Andrea Ruiz", "Bruno Díaz", "Lucía Paredes"])
    expect(data.workload.find((person: { name: string }) => person.name === "Lucía Paredes")).toMatchObject({ open: 2, overdue: 1 })
    expect(data.workload.find((person: { name: string }) => person.name === "Bruno Díaz")).toMatchObject({ open: 1, overdue: 0 })
    expect(Object.keys(data.workload[0]).sort()).toEqual(["_id", "heavy", "inReview", "name", "open", "overdue"])
    expect(data.totals).toMatchObject({ unassigned: 1, overdue: 1 })
  })

  it("las automatizaciones que mueven tareas también cuentan en el flujo", async () => {
    const { owner, boardId, create, insights } = await setup()
    await Board.updateOne({ _id: boardId }, { $push: { automations: { trigger: "task.approved", action: "move_task", actionValue: "done", isActive: true } } })
    const id = await create("Entregar llaves")
    await api().post(`/api/tasks/${id}/review`).set(owner.auth).expect(200)
    await api().post(`/api/tasks/${id}/approve`).set(owner.auth).expect(200)

    expect(await BoardActivity.countDocuments({ entityId: id, action: "task.moved", "metadata.toStatus": "done" })).toBe(1)
    expect((await insights()).flow.finished30).toBe(1)
  })
})
