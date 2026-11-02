import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { BoardActivity } from "../src/models/BoardActivity"
import { Notification } from "../src/models/Notification"
import { api, createBoard, createUser } from "./helpers"

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const member = await createUser({ name: "Lucía Paredes" })
  const helper = await createUser({ name: "Bruno Díaz" })
  const observer = await createUser({ name: "Marta Soto" })
  const outsider = await createUser({ name: "Pedro Lagos" })
  const board = await createBoard(owner.auth, { name: "Obra Las Lilas" })
  const boardId = board.body._id as string
  for (const person of [member, helper, observer]) await api().post("/api/boards/join").set(person.auth).send({ boardId, password: "clave123" }).expect(200)
  await api().post(`/api/boards/${boardId}/observers`).set(owner.auth).send({ memberId: observer.id, observer: true })
  const create = async (body: Record<string, unknown>) =>
    (await api().post(`/api/tasks/board/${boardId}`).set(owner.auth).send({ title: "Soldar baranda", description: "", priority: "medium", ...body })).body
  const assigned = (userId: string) => Notification.countDocuments({ user: userId, title: "Te asignaron una tarea" })
  return { owner, member, helper, observer, outsider, boardId, create, assigned }
}

describe("responsables de las tareas", () => {
  it("solo se puede asignar a quien participa en el tablero (no a observadores ni a gente de afuera)", async () => {
    const { member, observer, outsider, boardId, create } = await setup()
    const board = await Board.findById(boardId).lean()
    const isObserver = board!.observers.map(String).includes(observer.id)
    const task = await create({ assignees: [member.id, outsider.id, observer.id] })
    expect(task.assignees).toContain(member.id)
    expect(task.assignees).not.toContain(outsider.id)
    expect(isObserver).toBe(true)
    expect(task.assignees).not.toContain(observer.id)
  })

  it("avisa a quien recibe una tarea al crearla o al agregarlo después, pero no a quien se asigna solo", async () => {
    const { owner, member, helper, create, assigned } = await setup()
    const task = await create({ assignees: [member.id, owner.id] })
    expect(await assigned(member.id)).toBe(1)
    expect(await assigned(owner.id)).toBe(0)
    const notification = await Notification.findOne({ user: member.id, title: "Te asignaron una tarea" }).lean()
    expect(notification?.message).toBe('Andrea Ruiz te asignó "Soldar baranda" en el tablero "Obra Las Lilas".')

    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ title: "Soldar baranda piso 2", assignees: [member.id, owner.id] }).expect(200)
    expect(await assigned(member.id)).toBe(1)

    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ assignees: [member.id, owner.id, helper.id] }).expect(200)
    expect(await assigned(helper.id)).toBe(1)
    expect(await assigned(member.id)).toBe(1)
  })

  it("la automatización 'al asignar' corre solo cuando entra alguien nuevo", async () => {
    const { owner, member, boardId, create } = await setup()
    await Board.updateOne({ _id: boardId }, { $push: { automations: { trigger: "task.assigned", action: "record_activity", isActive: true } } })
    const task = await create({})
    const runs = () => BoardActivity.countDocuments({ board: boardId, action: "automation.task.assigned" })
    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ assignees: [member.id] }).expect(200)
    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ title: "Otro título", assignees: [member.id] }).expect(200)
    expect(await runs()).toBe(1)
  })

  it("si se cambia el título o la descripción de una tarea aprobada, la aprobación se anula", async () => {
    const { owner, create } = await setup()
    for (const change of [{ title: "Título nuevo" }, { description: "Se cambió el alcance" }]) {
      const task = await create({})
      await api().post(`/api/tasks/${task._id}/review`).set(owner.auth).expect(200)
      await api().post(`/api/tasks/${task._id}/approve`).set(owner.auth).expect(200)
      const res = await api().put(`/api/tasks/${task._id}`).set(owner.auth).send(change).expect(200)
      expect(res.body.reviewStatus).toBe("none")
    }
    const task = await create({})
    await api().post(`/api/tasks/${task._id}/review`).set(owner.auth).expect(200)
    await api().post(`/api/tasks/${task._id}/approve`).set(owner.auth).expect(200)
    const res = await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ priority: "high", title: "Soldar baranda" }).expect(200)
    expect(res.body.reviewStatus).toBe("approved")
  })
})
