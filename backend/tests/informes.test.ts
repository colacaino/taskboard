import crypto from "crypto"
import { describe, expect, it } from "vitest"
import { BoardActivity } from "../src/models/BoardActivity"
import { Board } from "../src/models/Board"
import { api, createBoard, createUser } from "./helpers"

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

const binary = (res: { on: (event: string, fn: (chunk?: Buffer) => void) => void }, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on("data", (chunk) => chunks.push(chunk as Buffer))
  res.on("end", () => done(null, Buffer.concat(chunks)))
}

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const board = await createBoard(owner.auth, { name: "Obra Las Lilas" })
  const boardId = board.body._id as string
  const make = (title: string) => api().post(`/api/tasks/board/${boardId}`).set(owner.auth).send({ title, description: "", priority: "medium" })
  const withPhoto = (await make("Losa con foto")).body._id as string
  const withoutEvidence = (await make("Tarea sin evidencia")).body._id as string
  const upload = await api()
    .post(`/api/tasks/${withPhoto}/evidence`)
    .set(owner.auth)
    .field("source", "camera")
    .field("latitude", "-33.4372")
    .field("longitude", "-70.6506")
    .attach("file", PNG, { filename: "foto.png", contentType: "image/png" })
    .expect(201)
  return { owner, boardId, withPhoto, withoutEvidence, upload }
}

const lastReportMessage = async (boardId: string) => (await BoardActivity.findOne({ board: boardId, action: "report.generated" }).sort({ createdAt: -1 }))?.message

describe("informe de evidencias en PDF", () => {
  it("guarda la huella SHA-256 de cada evidencia al subirla", async () => {
    const { upload } = await setup()
    expect(upload.body.evidence.sha256).toBe(crypto.createHash("sha256").update(PNG).digest("hex"))
  })

  it("descarga el informe de una tarea como PDF y lo deja en el historial", async () => {
    const { owner, boardId, withPhoto } = await setup()
    const res = await api().get(`/api/tasks/${withPhoto}/report`).set(owner.auth).buffer(true).parse(binary).expect(200)
    expect(res.headers["content-type"]).toBe("application/pdf")
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename="informe-losa-con-foto-\d{4}-\d{2}-\d{2}\.pdf"/)
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-")
    expect(await lastReportMessage(boardId)).toBe("Descargó un informe de evidencias (una tarea, 1 tarea)")
  })

  it("el informe del tablero filtra por alcance y por fechas", async () => {
    const { owner, boardId } = await setup()
    const report = (query: string) => api().get(`/api/boards/${boardId}/report${query}`).set(owner.auth).buffer(true).parse(binary).expect(200)

    await report("")
    expect(await lastReportMessage(boardId)).toBe("Descargó un informe de evidencias (tareas con evidencia, 1 tarea)")
    await report("?scope=all")
    expect(await lastReportMessage(boardId)).toBe("Descargó un informe de evidencias (todas las tareas, 2 tareas)")
    await report("?scope=approved")
    expect(await lastReportMessage(boardId)).toBe("Descargó un informe de evidencias (tareas aprobadas, 0 tareas)")
    await report("?from=2020-01-01&to=2020-01-31")
    expect(await lastReportMessage(boardId)).toMatch(/tareas con evidencia · 2020-01-01 a 2020-01-31, 0 tareas/)

    await api().get(`/api/boards/${boardId}/report?from=2026-02-01&to=2026-01-01`).set(owner.auth).expect(400)
  })

  it("solo quien ve el tablero puede sacar informes; quien solo mira también puede", async () => {
    const { boardId, withPhoto } = await setup()
    const stranger = await createUser()
    const observer = await createUser()
    await Board.updateOne({ _id: boardId }, { $push: { observers: observer.id } })
    await api().get(`/api/tasks/${withPhoto}/report`).set(stranger.auth).expect(403)
    await api().get(`/api/boards/${boardId}/report`).set(stranger.auth).expect(403)
    await api().get(`/api/boards/${boardId}/report`).set(observer.auth).buffer(true).parse(binary).expect(200)
  })
})
