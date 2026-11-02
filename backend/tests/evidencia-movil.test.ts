import { describe, expect, it } from "vitest"
import { api, createBoard, createUser } from "./helpers"

const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex")

const setup = async () => {
  const owner = await createUser()
  const board = await createBoard(owner.auth)
  const boardId = board.body._id as string
  const task = await api().post(`/api/tasks/board/${boardId}`).set(owner.auth).send({ title: "Fotos de la losa", description: "", priority: "medium" }).expect(201)
  return { owner, boardId, taskId: task.body._id as string }
}

describe("evidencia desde la app móvil", () => {
  it("guarda cuándo y dónde se tomó la foto", async () => {
    const { owner, taskId } = await setup()
    const takenAt = new Date(Date.now() - 60_000).toISOString()
    const res = await api()
      .post(`/api/tasks/${taskId}/evidence`)
      .set(owner.auth)
      .field("source", "camera")
      .field("takenAt", takenAt)
      .field("latitude", "-33.4372")
      .field("longitude", "-70.6506")
      .field("accuracy", "12")
      .field("description", "Lado norte")
      .attach("file", JPEG, { filename: "evidencia.jpg", contentType: "image/jpeg" })
      .expect(201)
    expect(res.body.evidence).toMatchObject({
      description: "Lado norte",
      capture: { source: "camera", takenAt, latitude: -33.4372, longitude: -70.6506, accuracy: 12 },
    })
    expect(res.body.evidence.capture.mocked).toBeUndefined()
  })

  it("una foto reenviada sin señal (mismo clientId) no se duplica, y la que se tomó hace horas conserva su hora", async () => {
    const { owner, taskId } = await setup()
    const takenAt = new Date(Date.now() - 3 * 3_600_000).toISOString()
    const send = () =>
      api()
        .post(`/api/tasks/${taskId}/evidence`)
        .set(owner.auth)
        .field("source", "camera")
        .field("takenAt", takenAt)
        .field("clientId", "pend-abc12345")
        .attach("file", JPEG, { filename: "evidencia.jpg", contentType: "image/jpeg" })
    const first = await send().expect(201)
    const again = await send().expect(200)
    expect(again.body.duplicate).toBe(true)
    expect(again.body.evidence._id).toBe(first.body.evidence._id)
    expect(again.body.task.evidence).toHaveLength(1)
    expect(first.body.evidence.capture.takenAt).toBe(takenAt)
  })

  it("marca la ubicación simulada y descarta datos sin sentido", async () => {
    const { owner, taskId } = await setup()
    const mocked = await api()
      .post(`/api/tasks/${taskId}/evidence`)
      .set(owner.auth)
      .field("source", "camera")
      .field("latitude", "-33.4")
      .field("longitude", "-70.6")
      .field("mocked", "true")
      .attach("file", JPEG, { filename: "a.jpg", contentType: "image/jpeg" })
      .expect(201)
    expect(mocked.body.evidence.capture.mocked).toBe(true)

    const nonsense = await api()
      .post(`/api/tasks/${taskId}/evidence`)
      .set(owner.auth)
      .field("source", "camera")
      .field("latitude", "500")
      .field("longitude", "-70.6")
      .field("takenAt", new Date(Date.now() + 86_400_000).toISOString())
      .attach("file", JPEG, { filename: "b.jpg", contentType: "image/jpeg" })
      .expect(201)
    expect(nonsense.body.evidence.capture).toEqual({ source: "camera" })

    const web = await api().post(`/api/tasks/${taskId}/evidence`).set(owner.auth).attach("file", JPEG, { filename: "c.jpg", contentType: "image/jpeg" }).expect(201)
    expect(web.body.evidence.capture).toBeUndefined()
  })

  it("lee una tarea por su id solo si se tiene acceso al tablero", async () => {
    const { owner, boardId, taskId } = await setup()
    const stranger = await createUser()
    const res = await api().get(`/api/tasks/${taskId}`).set(owner.auth).expect(200)
    expect(res.body).toMatchObject({ _id: taskId, board: boardId, title: "Fotos de la losa" })
    await api().get(`/api/tasks/${taskId}`).set(stranger.auth).expect(403)
    await api().get("/api/tasks/000000000000000000000000").set(owner.auth).expect(404)
  })
})
