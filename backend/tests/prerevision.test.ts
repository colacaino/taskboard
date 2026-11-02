import fs from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { Notification } from "../src/models/Notification"
import { api, createBoard, createUser } from "./helpers"

const jpeg = (variant = 0) => Buffer.from(`ffd8ffe000104a46494600010100000100010000${variant.toString(16).padStart(2, "0")}ffd9`, "hex")

const OBRA = { latitude: -33.4372, longitude: -70.6506 }

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const worker = await createUser({ name: "Lucía Paredes" })
  const board = await createBoard(owner.auth, { name: "Obra" })
  const boardId = board.body._id as string
  await api().post("/api/boards/join").set(worker.auth).send({ boardId, password: "clave123" }).expect(200)
  await Board.updateOne({ _id: boardId }, { $set: { supervisors: [owner.id] } })
  const newTask = async (title: string, extra: Record<string, unknown> = {}) =>
    (await api().post(`/api/tasks/board/${boardId}`).set(worker.auth).send({ title, description: "", priority: "medium", ...extra })).body._id as string
  const photo = (taskId: string, content: Buffer, place?: { latitude: number; longitude: number; accuracy?: number; mocked?: boolean }) => {
    const request = api().post(`/api/tasks/${taskId}/evidence`).set(worker.auth).field("source", "camera").field("takenAt", new Date().toISOString())
    if (place) {
      request.field("latitude", String(place.latitude)).field("longitude", String(place.longitude)).field("accuracy", String(place.accuracy ?? 8))
      if (place.mocked) request.field("mocked", "true")
    }
    return request.attach("file", content, { filename: "foto.jpg", contentType: "image/jpeg" }).expect(201)
  }
  const check = async (taskId: string) => (await api().get(`/api/tasks/${taskId}/evidence-check`).set(owner.auth).expect(200)).body
  return { owner, worker, boardId, newTask, photo, check }
}

const seedSite = async (ctx: Awaited<ReturnType<typeof setup>>) => {
  for (let i = 1; i <= 3; i++) {
    const id = await ctx.newTask(`Avance ${i}`)
    await ctx.photo(id, jpeg(i), { latitude: OBRA.latitude + i * 0.0001, longitude: OBRA.longitude })
  }
}

describe("pre-revisión automática de la evidencia", () => {
  it("una foto en la obra, con ubicación precisa y checklist completa, no muestra problemas", async () => {
    const ctx = await setup()
    await seedSite(ctx)
    const taskId = await ctx.newTask("Losa", { checklist: [{ label: "Fotos", done: true }] })
    await ctx.photo(taskId, jpeg(10), OBRA)
    expect(await ctx.check(taskId)).toMatchObject({ verdict: "ok", headline: "La evidencia no muestra problemas.", findings: [] })
  })

  it("avisa de foto repetida en otra tarea, GPS falso, foto lejos de la obra y checklist incompleta", async () => {
    const ctx = await setup()
    await seedSite(ctx)
    const taskId = await ctx.newTask("Ventanas", { checklist: [{ label: "Sellos", done: false }, { label: "Limpieza", done: true }] })
    await ctx.photo(taskId, jpeg(1), OBRA)
    await ctx.photo(taskId, jpeg(20), { ...OBRA, mocked: true })
    await ctx.photo(taskId, jpeg(21), { latitude: -33.0458, longitude: -71.6197 })

    const result = await ctx.check(taskId)
    expect(result.verdict).toBe("alert")
    const codes = result.findings.map((finding: { code: string }) => finding.code)
    expect(codes).toEqual(expect.arrayContaining(["duplicate", "mocked-location", "far-away", "checklist"]))
    expect(result.findings.find((finding: { code: string }) => finding.code === "duplicate").message).toMatch(/ya se usó como evidencia en «Avance 1»/)
    expect(result.findings.find((finding: { code: string }) => finding.code === "far-away").message).toMatch(/a 1\d\d km de donde se tomaron las demás fotos/)
    expect(result.findings[0].level).toBe("alert")
  })

  it("detecta un archivo que cambió en el servidor después de subirse", async () => {
    const ctx = await setup()
    const taskId = await ctx.newTask("Acta")
    const upload = await ctx.photo(taskId, jpeg(30), OBRA)
    fs.writeFileSync(path.join(process.cwd(), "uploads", path.basename(upload.body.evidence.url.split("?")[0])), jpeg(31))
    const result = await ctx.check(taskId)
    expect(result.findings).toContainEqual(expect.objectContaining({ level: "alert", code: "modified" }))
  })

  it("sin evidencia, o sin ubicación, también lo dice", async () => {
    const ctx = await setup()
    const empty = await ctx.newTask("Vacía")
    expect((await ctx.check(empty)).findings).toContainEqual(expect.objectContaining({ code: "no-evidence", level: "alert" }))
    const noPlace = await ctx.newTask("Sin GPS")
    await ctx.photo(noPlace, jpeg(40))
    expect((await ctx.check(noPlace)).findings).toContainEqual(expect.objectContaining({ code: "no-location", level: "warn" }))
  })

  it("al pedir revisión, el supervisor recibe un aviso con el resultado de la pre-revisión", async () => {
    const ctx = await setup()
    const taskId = await ctx.newTask("Ventanas")
    await ctx.photo(taskId, jpeg(50), { ...OBRA, mocked: true })
    await api().post(`/api/tasks/${taskId}/review`).set(ctx.worker.auth).expect(200)
    const notice = await Notification.findOne({ user: ctx.owner.id, entityId: taskId })
    expect(notice).toMatchObject({ title: "Revisión pendiente con alertas", kind: "warning" })
    expect(notice?.message).toBe('Lucía Paredes pidió revisión de "Ventanas". Pre-revisión: Hay una alerta: revísala antes de aprobar.')
  })

  it("quien no es del tablero no puede ver la pre-revisión", async () => {
    const ctx = await setup()
    const taskId = await ctx.newTask("Privada")
    const stranger = await createUser()
    await api().get(`/api/tasks/${taskId}/evidence-check`).set(stranger.auth).expect(403)
  })
})
