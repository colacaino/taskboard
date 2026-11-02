import { describe, expect, it } from "vitest"
import { api, createBoard, createUser } from "./helpers"

const setup = async () => {
  const owner = await createUser()
  const member = await createUser()
  const board = (await createBoard(owner.auth)).body
  await api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
  return { owner, member, board }
}

const newTask = async (auth: Record<string, string>, boardId: string, title: string, extra: Record<string, unknown> = {}) =>
  (await api().post(`/api/tasks/board/${boardId}`).set(auth).send({ title, ...extra }).expect(201)).body

describe("observadores", () => {
  it("el dueño pasa a alguien a observador: ve y comenta, pero no edita ni queda asignado", async () => {
    const { owner, member, board } = await setup()
    const task = await newTask(owner.auth, board._id, "Revisar planos", { assignees: [member.id] })
    expect(task.assignees).toContain(member.id)

    await api().post(`/api/boards/${board._id}/observers`).set(owner.auth).send({ memberId: member.id, observer: true }).expect(200)

    const people = await api().get(`/api/boards/${board._id}/members`).set(owner.auth).expect(200)
    expect(people.body.find((person: { id: string }) => person.id === member.id)).toMatchObject({ isObserver: true, isSupervisor: false })

    const tasks = await api().get(`/api/tasks/board/${board._id}`).set(member.auth).expect(200)
    const list = Array.isArray(tasks.body) ? tasks.body : tasks.body.data
    expect(list[0].assignees).not.toContain(member.id)

    await api().post(`/api/tasks/board/${board._id}`).set(member.auth).send({ title: "No debería" }).expect(403)
    await api().put(`/api/tasks/${task._id}`).set(member.auth).send({ title: "Tampoco" }).expect(403)
    await api().post(`/api/tasks/${task._id}/comments`).set(member.auth).send({ text: "Visto, se ve bien" }).expect(201)

    await api().post(`/api/boards/${board._id}/observers`).set(owner.auth).send({ memberId: member.id, observer: false }).expect(200)
    await newTask(member.auth, board._id, "Ahora sí")
  })

  it("solo el dueño cambia quién observa, y el dueño no puede ser observador", async () => {
    const { owner, member, board } = await setup()
    await api().post(`/api/boards/${board._id}/observers`).set(member.auth).send({ memberId: owner.id, observer: true }).expect(403)
    await api().post(`/api/boards/${board._id}/observers`).set(owner.auth).send({ memberId: owner.id, observer: true }).expect(400)
    const stranger = await createUser()
    await api().post(`/api/boards/${board._id}/observers`).set(owner.auth).send({ memberId: stranger.id, observer: true }).expect(404)
  })
})

describe("dependencias entre tareas", () => {
  it("bloquea mover una tarea hasta que termina aquella de la que depende", async () => {
    const { owner, board } = await setup()
    const first = await newTask(owner.auth, board._id, "Comprar materiales")
    const second = await newTask(owner.auth, board._id, "Instalar")
    await api().post(`/api/tasks/${second._id}/dependencies`).set(owner.auth).send({ dependsOnId: first._id }).expect(200)

    const blocked = await api().put(`/api/tasks/${second._id}`).set(owner.auth).send({ status: "doing" })
    expect(blocked.status).toBe(400)
    expect(blocked.body.error).toMatch(/bloqueada/)

    await api().delete(`/api/tasks/${second._id}/dependencies/${first._id}`).set(owner.auth).expect(200)
    await api().put(`/api/tasks/${second._id}`).set(owner.auth).send({ status: "doing" }).expect(200)
  })

  it("no permite ciclos, ni directos ni indirectos", async () => {
    const { owner, board } = await setup()
    const a = await newTask(owner.auth, board._id, "A")
    const b = await newTask(owner.auth, board._id, "B")
    const c = await newTask(owner.auth, board._id, "C")
    await api().post(`/api/tasks/${b._id}/dependencies`).set(owner.auth).send({ dependsOnId: a._id }).expect(200)
    await api().post(`/api/tasks/${c._id}/dependencies`).set(owner.auth).send({ dependsOnId: b._id }).expect(200)

    const direct = await api().post(`/api/tasks/${a._id}/dependencies`).set(owner.auth).send({ dependsOnId: b._id })
    expect(direct.status).toBe(400)
    expect(direct.body.error).toMatch(/ciclo/)
    await api().post(`/api/tasks/${a._id}/dependencies`).set(owner.auth).send({ dependsOnId: c._id }).expect(400)
    await api().post(`/api/tasks/${a._id}/dependencies`).set(owner.auth).send({ dependsOnId: a._id }).expect(400)
  })

  it("al borrar una tarea, las que dependían de ella quedan libres", async () => {
    const { owner, board } = await setup()
    const first = await newTask(owner.auth, board._id, "Primero")
    const second = await newTask(owner.auth, board._id, "Después")
    await api().post(`/api/tasks/${second._id}/dependencies`).set(owner.auth).send({ dependsOnId: first._id }).expect(200)
    await api().delete(`/api/tasks/${first._id}`).set(owner.auth).expect(200)

    const tasks = await api().get(`/api/tasks/board/${board._id}`).set(owner.auth)
    const list = Array.isArray(tasks.body) ? tasks.body : tasks.body.data
    expect(list.find((task: { _id: string }) => task._id === second._id).dependsOn).toEqual([])
    await api().put(`/api/tasks/${second._id}`).set(owner.auth).send({ status: "doing" }).expect(200)
  })
})
