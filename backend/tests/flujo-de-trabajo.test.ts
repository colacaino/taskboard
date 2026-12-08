import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { BoardActivity } from "../src/models/BoardActivity"
import { Notification } from "../src/models/Notification"
import { Task } from "../src/models/Task"
import { Workspace } from "../src/models/Workspace"
import { WorkspaceMember } from "../src/models/WorkspaceMember"
import { api, createBoard, createUser } from "./helpers"

const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF")

const setup = async (boardBody: Record<string, unknown> = {}) => {
  const owner = await createUser({ name: "Paula Soto" })
  const worker = await createUser({ name: "Camila Rojas" })
  const helper = await createUser({ name: "Diego Mena" })
  const board = (await createBoard(owner.auth, { name: "Obra Los Aromos", ...boardBody })).body
  for (const person of [worker, helper]) {
    await api().post("/api/boards/join").set(person.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
  }
  const create = async (body: Record<string, unknown> = {}) =>
    (await api().post(`/api/tasks/board/${board._id}`).set(owner.auth).send({ title: "Instalar ventanas", ...body }).expect(201)).body
  return { owner, worker, helper, boardId: board._id as string, create }
}

const rewindSession = (taskId: string, minutes: number) =>
  Task.updateOne({ _id: taskId, "workSessions.endedAt": null }, { $set: { "workSessions.$.startedAt": new Date(Date.now() - minutes * 60_000) } })

describe("responsable de la tarea", () => {
  it("la primera persona asignada responde por la tarea y se puede cambiar sin perder colaboradores", async () => {
    const { owner, worker, helper, create } = await setup()
    const task = await create({ assignees: [worker.id, helper.id] })
    expect(task.responsible).toBe(worker.id)

    const changed = await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ responsible: helper.id }).expect(200)
    expect(changed.body.responsible).toBe(helper.id)
    expect(changed.body.assignees).toEqual(expect.arrayContaining([worker.id, helper.id]))

    const record = await BoardActivity.findOne({ entityId: task._id, action: "task.responsible.changed" }).lean()
    expect(record?.message).toBe('Pasó "Instalar ventanas" de Camila Rojas a Diego Mena')
    const notice = await Notification.findOne({ user: helper.id, title: "Ahora respondes por una tarea" }).lean()
    expect(String(notice?.entityId)).toBe(task._id)
  })

  it("si se quita al responsable, pasa a quien sigue; sin asignados queda sin responsable", async () => {
    const { owner, worker, helper, create } = await setup()
    const task = await create({ assignees: [worker.id, helper.id] })
    const next = await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ assignees: [helper.id] }).expect(200)
    expect(next.body.responsible).toBe(helper.id)
    const none = await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ assignees: [] }).expect(200)
    expect(none.body.responsible).toBeNull()
  })

  it("tomar una tarea: solo la primera persona se la queda", async () => {
    const { worker, helper, create } = await setup()
    const task = await create()
    const [first, second] = await Promise.all([
      api().post(`/api/tasks/${task._id}/take`).set(worker.auth),
      api().post(`/api/tasks/${task._id}/take`).set(helper.auth),
    ])
    expect([first.status, second.status].sort()).toEqual([200, 409])
    const loser = first.status === 409 ? first : second
    expect(loser.body.code).toBe("TASK_TAKEN")
    const stored = await Task.findById(task._id).lean()
    expect(stored?.assignees).toHaveLength(1)
    expect(String(stored?.responsible)).toBe(String(stored?.assignees[0]))
  })

  it("al sacar a alguien del tablero se informa cuántas tareas quedan sin responsable", async () => {
    const { owner, worker, helper, boardId, create } = await setup()
    await create({ assignees: [worker.id] })
    await create({ title: "Sellar juntas", assignees: [worker.id, helper.id] })
    const res = await api().delete(`/api/boards/${boardId}/members/${worker.id}`).set(owner.auth).expect(200)
    expect(res.body.orphanedTasks).toBe(1)
    const shared = await Task.findOne({ board: boardId, title: "Sellar juntas" }).lean()
    expect(String(shared?.responsible)).toBe(helper.id)
  })
})

describe("empezar, pausar y sesiones de trabajo", () => {
  it("empezar asigna a quien empieza, mueve a la columna siguiente y abre una sesión", async () => {
    const { worker, create } = await setup()
    const task = await create()
    const res = await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    expect(res.body.task.status).toBe("doing")
    expect(res.body.task.responsible).toBe(worker.id)
    expect(res.body.task.startedAt).toBeTruthy()
    expect(res.body.task.workSessions).toHaveLength(1)
    expect(res.body.task.workSessions[0]).toMatchObject({ user: worker.id, endedAt: null })
    expect(await BoardActivity.countDocuments({ entityId: task._id, action: "task.moved", "metadata.toStatus": "doing" })).toBe(1)
  })

  it("pulsar dos veces o empezar desde dos dispositivos no duplica la sesión", async () => {
    const { worker, create } = await setup()
    const task = await create()
    await Promise.all([1, 2, 3].map(() => api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)))
    const stored = await Task.findById(task._id).lean()
    expect(stored?.workSessions).toHaveLength(1)

    await rewindSession(task._id, 30)
    await Promise.all([1, 2].map(() => api().post(`/api/tasks/${task._id}/pause`).set(worker.auth).expect(200)))
    const paused = await Task.findById(task._id).lean()
    expect(paused?.timeSpent).toBe(30)
    expect(paused?.workSessions[0].minutes).toBe(30)
  })

  it("cada persona tiene su propia sesión y el total suma las dos", async () => {
    const { worker, helper, create } = await setup()
    const task = await create()
    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    await api().post(`/api/tasks/${task._id}/start`).set(helper.auth).expect(200)
    await Task.updateOne({ _id: task._id }, { $set: { "workSessions.0.startedAt": new Date(Date.now() - 20 * 60_000), "workSessions.1.startedAt": new Date(Date.now() - 45 * 60_000) } })
    await api().post(`/api/tasks/${task._id}/pause`).set(worker.auth).expect(200)
    const afterFirst = await Task.findById(task._id).lean()
    expect(afterFirst?.timeSpent).toBe(20)
    expect(afterFirst?.workSessions.filter((session) => !session.endedAt)).toHaveLength(1)
    await api().post(`/api/tasks/${task._id}/pause`).set(helper.auth).expect(200)
    expect((await Task.findById(task._id).lean())?.timeSpent).toBe(65)
  })

  it("empezar otra tarea pausa la que estaba en marcha", async () => {
    const { worker, create } = await setup()
    const first = await create()
    const second = await create({ title: "Pintar muro" })
    await api().post(`/api/tasks/${first._id}/start`).set(worker.auth).expect(200)
    const res = await api().post(`/api/tasks/${second._id}/start`).set(worker.auth).expect(200)
    expect(res.body.paused).toEqual([{ _id: first._id, title: "Instalar ventanas" }])
    const stored = await Task.findById(first._id).lean()
    expect(stored?.workSessions[0].endedAt).toBeTruthy()
    const active = await api().get("/api/tasks/active-session").set(worker.auth).expect(200)
    expect(active.body).toMatchObject({ taskId: second._id, title: "Pintar muro" })
  })

  it("el cronómetro antiguo sigue funcionando como inicio y pausa", async () => {
    const { worker, create } = await setup()
    const task = await create()
    const started = await api().post(`/api/tasks/${task._id}/timer`).set(worker.auth).expect(200)
    expect(started.body.workSessions).toHaveLength(1)
    const stopped = await api().post(`/api/tasks/${task._id}/timer`).set(worker.auth).expect(200)
    expect(stopped.body.workSessions[0].endedAt).toBeTruthy()
  })

  it("una sesión olvidada se puede corregir y queda el registro del ajuste", async () => {
    const { owner, worker, helper, create } = await setup()
    const task = await create()
    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    await rewindSession(task._id, 600)
    const paused = await api().post(`/api/tasks/${task._id}/pause`).set(worker.auth).expect(200)
    const sessionId = paused.body.workSessions[0]._id
    await api().put(`/api/tasks/${task._id}/sessions/${sessionId}`).set(helper.auth).send({ minutes: 60, reason: "No era mía" }).expect(403)
    await api().put(`/api/tasks/${task._id}/sessions/${sessionId}`).set(worker.auth).send({ minutes: 90 }).expect(400)
    const fixed = await api().put(`/api/tasks/${task._id}/sessions/${sessionId}`).set(worker.auth).send({ minutes: 90, reason: "Olvidé pausar al almuerzo" }).expect(200)
    expect(fixed.body.timeSpent).toBe(90)
    expect(fixed.body.workSessions[0]).toMatchObject({ minutes: 90, originalMinutes: 600, adjustReason: "Olvidé pausar al almuerzo" })
    await api().put(`/api/tasks/${task._id}/sessions/${sessionId}`).set(owner.auth).send({ minutes: 120, reason: "Acordado con Camila" }).expect(200)
    expect((await Task.findById(task._id).lean())?.workSessions[0].originalMinutes).toBe(600)
  })
})

describe("entrega y aprobación", () => {
  it("enviar a revisión exige checklist completo y evidencia cuando el tablero la pide", async () => {
    const { owner, worker, boardId, create } = await setup()
    await Board.updateOne({ _id: boardId, "columns.key": "done" }, { $set: { "columns.$.requiresEvidence": true } })
    const task = await create({ checklist: [{ label: "Medir vano", done: true }, { label: "Sellar", done: false }] })
    const blocked = await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(400)
    expect(blocked.body.code).toBe("REVIEW_INCOMPLETE")
    expect(blocked.body.missing.map((item: { code: string }) => item.code)).toEqual(["checklist", "evidence"])

    await api().put(`/api/tasks/${task._id}`).set(worker.auth).send({ checklist: [{ label: "Medir vano", done: true }, { label: "Sellar", done: true }] }).expect(200)
    await api().post(`/api/tasks/${task._id}/evidence`).set(worker.auth).attach("file", pdf, { filename: "acta.pdf", contentType: "application/pdf" }).expect(201)
    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    const sent = await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    expect(sent.body.reviewStatus).toBe("pending")
    expect(sent.body.reviewRequestedAt).toBeTruthy()
    expect(sent.body.workSessions[0].endedAt).toBeTruthy()

    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(400)
    const notice = await Notification.findOne({ user: owner.id, entityId: task._id }).sort({ createdAt: -1 }).lean()
    expect(notice?.title).toMatch(/Revisión pendiente/)
  })

  it("al devolver una tarea el motivo queda en la tarea, en los comentarios y avisa a quien la lleva", async () => {
    const { owner, worker, create } = await setup()
    const task = await create({ assignees: [worker.id] })
    await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    const res = await api().post(`/api/tasks/${task._id}/reject`).set(owner.auth).send({ reason: "Falta la foto del sello inferior" }).expect(200)
    expect(res.body.reviewNote).toBe("Falta la foto del sello inferior")
    expect(res.body.comments.at(-1).text).toBe("Devuelta para corregir: Falta la foto del sello inferior")
    const notice = await Notification.findOne({ user: worker.id, title: "Tarea devuelta para corregir" }).lean()
    expect(notice?.message).toContain("Falta la foto del sello inferior")

    const restarted = await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    expect(restarted.body.task.workSessions).toHaveLength(1)
    const again = await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    expect(again.body.reviewStatus).toBe("pending")
    expect(again.body.reviewNote).toBeUndefined()
  })

  it("mover una tarea aprobada no anula la aprobación, pero agregar evidencia sí", async () => {
    const { owner, worker, create } = await setup()
    const task = await create()
    await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    await api().post(`/api/tasks/${task._id}/approve`).set(owner.auth).expect(200)
    const moved = await api().put(`/api/tasks/${task._id}`).set(worker.auth).send({ status: "done" }).expect(200)
    expect(moved.body.reviewStatus).toBe("approved")
    expect(moved.body.completedAt).toBeTruthy()
    const withFile = await api().post(`/api/tasks/${task._id}/evidence`).set(worker.auth).attach("file", pdf, { filename: "extra.pdf", contentType: "application/pdf" }).expect(201)
    expect(withFile.body.task.reviewStatus).toBe("none")
    expect(await BoardActivity.countDocuments({ entityId: task._id, action: "task.review.reset" })).toBe(1)
  })

  it("si el tablero cierra solo con aprobación, ningún camino deja terminar sin ella", async () => {
    const { owner, worker, boardId, create } = await setup()
    await api().put(`/api/boards/${boardId}`).set(owner.auth).send({ requireApprovalToClose: true }).expect(200)
    const task = await create()
    const direct = await api().put(`/api/tasks/${task._id}`).set(worker.auth).send({ status: "done" }).expect(400)
    expect(direct.body.code).toBe("MOVE_BLOCKED")
    await api().post("/api/tasks/reorder").set(worker.auth).send({ boardId, columnKey: "done", orderedIds: [task._id] }).expect(400)
    await api().post(`/api/tasks/board/${boardId}`).set(worker.auth).send({ title: "Directo a listo", status: "done" }).expect(400)
    expect((await Task.findById(task._id).lean())?.status).toBe("todo")

    await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    await api().post(`/api/tasks/${task._id}/approve`).set(owner.auth).expect(200)
    await api().put(`/api/tasks/${task._id}`).set(worker.auth).send({ status: "done" }).expect(200)
  })

  it("reordenar y las automatizaciones respetan la evidencia y las dependencias", async () => {
    const { owner, worker, boardId, create } = await setup()
    await Board.updateOne({ _id: boardId, "columns.key": "doing" }, { $set: { "columns.$.requiresEvidence": true } })
    const task = await create()
    const res = await api().post("/api/tasks/reorder").set(worker.auth).send({ boardId, columnKey: "doing", orderedIds: [task._id] }).expect(400)
    expect(res.body.error).toMatch(/pide evidencia/)

    await Board.updateOne({ _id: boardId }, { $push: { automations: { trigger: "task.assigned", action: "move_task", actionValue: "doing", isActive: true } } })
    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ assignees: [worker.id] }).expect(200)
    expect((await Task.findById(task._id).lean())?.status).toBe("todo")
  })

  it("en un tablero con supervisión la columna final pide evidencia", async () => {
    const { worker, create } = await setup({ boardType: "supervised" })
    const task = await create()
    const res = await api().put(`/api/tasks/${task._id}`).set(worker.auth).send({ status: "done" }).expect(400)
    expect(res.body.error).toMatch(/pide evidencia/)
  })
})

describe("bloqueos", () => {
  it("bloquear pide motivo, pausa el trabajo, avisa y luego se puede quitar", async () => {
    const { owner, worker, helper, create } = await setup()
    const task = await create()
    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
    await api().post(`/api/tasks/${task._id}/block`).set(worker.auth).send({ reason: " " }).expect(400)
    const blocked = await api().post(`/api/tasks/${task._id}/block`).set(worker.auth).send({ reason: "No llegó el vidrio", kind: "material", helperId: helper.id }).expect(200)
    expect(blocked.body.blocked).toMatchObject({ kind: "material", reason: "No llegó el vidrio", helper: helper.id })
    expect(blocked.body.workSessions[0].endedAt).toBeTruthy()
    expect(await Notification.countDocuments({ user: helper.id, title: "Te pidieron ayuda con un bloqueo" })).toBe(1)
    expect(await Notification.countDocuments({ user: owner.id, title: "Tarea bloqueada" })).toBe(0)

    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(400)
    await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(400)

    const free = await api().delete(`/api/tasks/${task._id}/block`).set(helper.auth).expect(200)
    expect(free.body.blocked).toBeNull()
    expect(await Notification.countDocuments({ user: worker.id, title: "Ya puedes continuar" })).toBe(1)
    await api().post(`/api/tasks/${task._id}/start`).set(worker.auth).expect(200)
  })

  it("avisa cuando termina la tarea que impedía avanzar", async () => {
    const { owner, worker, create } = await setup()
    const base = await create({ title: "Montar marco" })
    const next = await create({ title: "Instalar vidrio", assignees: [worker.id] })
    await api().post(`/api/tasks/${next._id}/dependencies`).set(owner.auth).send({ dependsOnId: base._id }).expect(200)
    const waiting = await api().post(`/api/tasks/${next._id}/start`).set(worker.auth).expect(400)
    expect(waiting.body.error).toMatch(/bloqueada por otra/)
    await api().put(`/api/tasks/${base._id}`).set(owner.auth).send({ status: "done" }).expect(200)
    const notice = await Notification.findOne({ user: worker.id, title: "Ya puedes continuar" }).lean()
    expect(notice?.message).toBe('Se terminó "Montar marco", así que "Instalar vidrio" ya no espera a ninguna tarea.')
    expect(String(notice?.entityId)).toBe(next._id)
  })
})

describe("mis tareas e integrantes", () => {
  it("quien supervisa ve las tareas que esperan su revisión aunque no sean suyas", async () => {
    const { owner, worker, helper, create } = await setup()
    const task = await create({ assignees: [worker.id] })
    const other = await createUser()
    const foreign = (await createBoard(other.auth, { name: "Otra empresa" })).body
    const foreignTask = (await api().post(`/api/tasks/board/${foreign._id}`).set(other.auth).send({ title: "Ajena" }).expect(201)).body
    await api().post(`/api/tasks/${foreignTask._id}/review`).set(other.auth).expect(200)

    expect((await api().get("/api/tasks/my-tasks").set(helper.auth)).body).toHaveLength(0)
    await api().post(`/api/tasks/${task._id}/review`).set(worker.auth).expect(200)
    const mine = (await api().get("/api/tasks/my-tasks").set(owner.auth)).body
    expect(mine.map((item: { _id: string }) => item._id)).toEqual([task._id])
    expect(mine[0].board.owner).toBe(owner.id)
    expect((await api().get("/api/tasks/my-tasks").set(helper.auth)).body).toHaveLength(0)
  })

  it("se puede crear un tablero eligiendo personas de la empresa, sin clave, y sumar más después", async () => {
    const owner = await createUser({ name: "Paula Soto" })
    const mate = await createUser({ name: "Camila Rojas" })
    const later = await createUser({ name: "Diego Mena" })
    const outsider = await createUser()
    const workspace = await Workspace.findOne({ owner: owner.id })
    for (const person of [mate, later]) await WorkspaceMember.create({ workspace: workspace!._id, user: person.id, role: "member" })

    const res = await api()
      .post("/api/boards")
      .set(owner.auth)
      .send({ name: "Mantención", boardType: "team", workspaceId: workspace!._id, memberIds: [mate.id, outsider.id] })
      .expect(201)
    expect(res.body.members).toEqual([owner.id, mate.id])
    expect(await Notification.countDocuments({ user: mate.id, title: "Te sumaron a un tablero" })).toBe(1)

    const candidates = await api().get(`/api/boards/${res.body._id}/candidates`).set(owner.auth).expect(200)
    expect(candidates.body.map((person: { id: string }) => person.id)).toEqual([later.id])
    await api().get(`/api/boards/${res.body._id}/candidates`).set(mate.auth).expect(403)
    await api().post(`/api/boards/${res.body._id}/members`).set(owner.auth).send({ userIds: [outsider.id] }).expect(400)
    await api().post(`/api/boards/${res.body._id}/members`).set(owner.auth).send({ userIds: [later.id] }).expect(200)
    await api().get(`/api/tasks/board/${res.body._id}`).set(later.auth).expect(200)
    await api().get(`/api/tasks/board/${res.body._id}`).set(outsider.auth).expect(403)
  })
})

describe("indicadores de tiempo", () => {
  it("separan espera, trabajo activo, tareas sin empezar y bloqueos", async () => {
    const { owner, worker, boardId, create } = await setup()
    const started = await create({ assignees: [worker.id], timeEstimate: 60 })
    await create({ title: "Sin empezar", assignees: [worker.id] })
    const stuck = await create({ title: "Detenida", assignees: [worker.id] })
    await Task.collection.updateOne({ title: "Instalar ventanas", board: (await Task.findById(started._id))!.board }, { $set: { createdAt: new Date(Date.now() - 5 * 3_600_000) } })
    await api().post(`/api/tasks/${started._id}/start`).set(worker.auth).expect(200)
    await rewindSession(started._id, 40)
    await api().put(`/api/tasks/${started._id}`).set(worker.auth).send({ status: "done" }).expect(200)
    await api().post(`/api/tasks/${stuck._id}/block`).set(worker.auth).send({ reason: "Falta permiso municipal", kind: "decision" }).expect(200)

    const { body } = await api().get(`/api/boards/${boardId}/insights`).set(owner.auth).expect(200)
    expect(body.time.startedCount).toBe(1)
    expect(body.time.waitMedianHours).toBeCloseTo(5, 0)
    expect(body.time.activeMinutes).toBe(40)
    expect(body.time.notStarted.map((item: { title: string }) => item.title).sort()).toEqual(["Detenida", "Sin empezar"])
    expect(body.time.estimate).toEqual({ tasks: 1, estimatedMinutes: 60, spentMinutes: 40 })
    expect(body.blocked).toMatchObject({ count: 1, byKind: { decision: 1 } })
  })
})
