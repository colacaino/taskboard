import { afterEach, describe, expect, it, vi } from "vitest"
import type Anthropic from "@anthropic-ai/sdk"
import { AiInsight } from "../src/models/AiInsight"
import { Board } from "../src/models/Board"
import { Whiteboard } from "../src/models/Whiteboard"
import { setAiClientForTests } from "../src/utils/ai"
import { api, createBoard, createUser } from "./helpers"

const fakeAi = (reply: (content: string) => unknown, stopReason = "end_turn") => {
  const calls: Array<{ system: string; content: string; model: string }> = []
  const client = {
    messages: {
      parse: async (params: { system: string; model: string; messages: Array<{ content: string }> }) => {
        calls.push({ system: params.system, content: params.messages[0].content, model: params.model })
        return { stop_reason: stopReason, parsed_output: stopReason === "end_turn" ? reply(params.messages[0].content) : null, usage: { input_tokens: 900, output_tokens: 200 } }
      },
    },
  } as unknown as Pick<Anthropic, "messages">
  setAiClientForTests(client)
  return calls
}

afterEach(() => {
  setAiClientForTests(null)
  delete process.env.AI_PROVIDER
  vi.unstubAllGlobals()
})

const setup = async () => {
  const owner = await createUser({ name: "Andrea Ruiz" })
  const board = await createBoard(owner.auth, { name: "Obra Las Lilas" })
  const boardId = board.body._id as string
  const late = await api()
    .post(`/api/tasks/board/${boardId}`)
    .set(owner.auth)
    .send({ title: "Hormigonado losa 5", description: "", priority: "high", dueDate: "2020-01-10", assignees: [owner.id] })
  return { owner, boardId, lateTaskId: late.body._id as string }
}

const summaryReply = () => ({
  headline: "El tablero avanza, pero hay una tarea atrasada.",
  progress: "Sin tareas terminadas esta semana.",
  highlights: ["Se creó la tarea de hormigonado"],
  risks: [{ title: "Hormigonado atrasado", detail: "Venció hace tiempo y no tiene evidencia.", taskRefs: ["T1"] }],
  nextSteps: ["Reprogramar el hormigonado"],
})

describe("asistente local (gratis, sin IA externa)", () => {
  it("sin configurar nada, resume el tablero con reglas y no gasta cupo ni guarda nada", async () => {
    const { owner, boardId, lateTaskId } = await setup()
    expect((await api().get("/api/boards/ai/status").set(owner.auth).expect(200)).body).toEqual({ enabled: true, provider: "local", label: "Asistente de TaskBoard" })

    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(res.body).toMatchObject({ provider: "local", engine: "Asistente de TaskBoard", quota: null, cached: false })
    expect(res.body.summary.headline).toBe("Un tema pide atención: una tarea atrasada.")
    expect(res.body.summary.risks[0]).toMatchObject({ title: "Una tarea atrasada", taskIds: [lateTaskId] })
    expect(res.body.summary.nextSteps[0]).toMatch(/Reprogramar o reforzar «Hormigonado losa 5»/)
    expect(await AiInsight.countDocuments({ board: boardId })).toBe(0)
  })

  it("convierte notas en tareas: viñetas como checklist, flechas como dependencias y sin repetir lo que existe", async () => {
    const { owner, boardId } = await setup()
    await Whiteboard.create({
      board: boardId,
      items: [
        { id: "titulo", type: "text", x: 0, y: -200, w: 600, h: 50, stroke: "#1b1733", text: "Planificación semana 44", fontSize: 32 },
        { id: "a", type: "sticky", x: 0, y: 0, w: 200, h: 200, fill: "#fff1a8", text: "Comprar repuestos\n- Pedir cotización\n- Elegir proveedor" },
        { id: "b", type: "diamond", x: 300, y: 0, w: 200, h: 150, stroke: "#1b1733", strokeWidth: 3, text: "¿Llueve el jueves?" },
        { id: "c", type: "sticky", x: 600, y: 0, w: 200, h: 200, fill: "#fff1a8", text: "Hormigonado losa 5" },
        { id: "etiqueta", type: "text", x: 250, y: 220, w: 80, h: 30, stroke: "#8d89a0", text: "sí" },
        { id: "flecha", type: "arrow", x: 0, y: 0, w: 1, h: 1, points: [0, 0, 1, 1], stroke: "#1b1733", strokeWidth: 3, startId: "a", endId: "b" },
      ],
    })
    const res = await api().post(`/api/boards/${boardId}/ai/whiteboard-tasks`).set(owner.auth).send({}).expect(200)
    expect(res.body.tasks).toEqual([
      { title: "Comprar repuestos", description: "", checklist: ["Pedir cotización", "Elegir proveedor"], sourceItemIds: ["a"], dependsOn: [] },
      { title: "Decidir: Llueve el jueves", description: "", checklist: [], sourceItemIds: ["b"], dependsOn: [0] },
    ])
    expect(res.body.note).toBe("Se omitieron 3 elementos: títulos de la pizarra o tareas que ya existen.")
  })
})

describe("Ollama (IA gratuita en tu computador o servidor)", () => {
  it("usa Ollama con salida estructurada y guarda el resultado para no repetir el trabajo", async () => {
    process.env.AI_PROVIDER = "ollama"
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ message: { content: JSON.stringify(summaryReply()) }, prompt_eval_count: 500, eval_count: 120 })))
    vi.stubGlobal("fetch", fetchMock)
    const { owner, boardId, lateTaskId } = await setup()

    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(res.body).toMatchObject({ provider: "ollama", engine: "IA local (qwen2.5:3b)", quota: null })
    expect(res.body.summary.risks[0].taskIds).toEqual([lateTaskId])
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string }]
    expect(url).toBe("http://localhost:11434/api/chat")
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({ model: "qwen2.5:3b", stream: false })
    expect(body.format.type).toBe("object")

    const again = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(again.body.cached).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("si Ollama no está corriendo, responde el asistente local sin que la persona note un error", async () => {
    process.env.AI_PROVIDER = "ollama"
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))))
    const { owner, boardId } = await setup()
    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(res.body.provider).toBe("local")
    expect(res.body.summary.risks[0].title).toBe("Una tarea atrasada")
    expect(await AiInsight.countDocuments({ board: boardId })).toBe(0)
  })
})

describe("Claude (de pago, opcional)", () => {

  it("resume con los datos reales del tablero y traduce las referencias a ids de tareas", async () => {
    const calls = fakeAi(summaryReply)
    const { owner, boardId, lateTaskId } = await setup()
    expect((await api().get("/api/boards/ai/status").set(owner.auth).expect(200)).body).toMatchObject({ enabled: true, provider: "anthropic", label: "Claude (claude-opus-5-5)" })

    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(res.body.summary.risks[0].taskIds).toEqual([lateTaskId])
    expect(res.body.cached).toBe(false)
    expect(res.body.quota).toEqual({ limit: 10, remaining: 9 })

    expect(calls).toHaveLength(1)
    expect(calls[0].content).toContain('T1 "Hormigonado losa 5"')
    expect(calls[0].content).toContain("responsables: Andrea Ruiz")
    expect(calls[0].content).toContain("(ATRASADA)")
    expect(calls[0].content).not.toMatch(/@ejemplo\.com/)
    expect(calls[0].system).toMatch(/no evalúes ni compares el desempeño de las personas/)
  })

  it("si el tablero no cambió, reutiliza el resumen sin volver a consultar ni gastar cupo", async () => {
    const calls = fakeAi(summaryReply)
    const { owner, boardId } = await setup()
    await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    const again = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(200)
    expect(again.body.cached).toBe(true)
    expect(calls).toHaveLength(1)
    expect(await AiInsight.countDocuments({ board: boardId })).toBe(1)

    const forced = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({ force: true }).expect(200)
    expect(forced.body.cached).toBe(false)
    expect(calls).toHaveLength(2)
  })

  it("respeta el cupo diario del plan", async () => {
    fakeAi(summaryReply)
    const { owner, boardId } = await setup()
    const board = await Board.findById(boardId)
    const filler = Array.from({ length: 10 }, (_, i) => ({ board: boardId, workspace: board!.workspaceId, user: owner.id, kind: "summary", inputHash: `x${i}`, result: {}, aiModel: "m" }))
    await AiInsight.insertMany(filler)
    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(429)
    expect(res.body.error).toMatch(/Se acabaron las 10 consultas/)
  })

  it("si la IA se niega o responde a medias, lo dice con claridad", async () => {
    fakeAi(summaryReply, "refusal")
    const { owner, boardId } = await setup()
    const res = await api().post(`/api/boards/${boardId}/ai/summary`).set(owner.auth).send({}).expect(422)
    expect(res.body.error).toMatch(/no pudo procesar/)
  })

  it("quien no es del tablero no puede pedir resúmenes", async () => {
    fakeAi(summaryReply)
    const { boardId } = await setup()
    const stranger = await createUser()
    await api().post(`/api/boards/${boardId}/ai/summary`).set(stranger.auth).send({}).expect(403)
  })
})

describe("Claude: de la pizarra a tareas", () => {
  it("lee notas, textos y flechas en orden y devuelve propuestas sin crear nada", async () => {
    const calls = fakeAi(() => ({
      tasks: [
        { title: "Confirmar la bomba de hormigón", description: "Para el jueves 7:30", checklist: [], sourceRefs: ["N1"], dependsOn: [] },
        { title: "Llevar probetas al laboratorio", description: "", checklist: ["Rotular probetas"], sourceRefs: ["N2"], dependsOn: [0, 7] },
      ],
      note: "",
    }))
    const { owner, boardId } = await setup()
    await Whiteboard.create({
      board: boardId,
      items: [
        { id: "b", type: "sticky", x: 300, y: 0, w: 200, h: 200, fill: "#fff1a8", text: "¿Probetas al laboratorio el mismo día?" },
        { id: "a", type: "sticky", x: 0, y: 0, w: 200, h: 200, fill: "#fff1a8", text: "Confirmar bomba jueves 7:30" },
        { id: "flecha", type: "arrow", x: 0, y: 0, w: 1, h: 1, points: [0, 0, 1, 1], stroke: "#1b1733", strokeWidth: 3, startId: "a", endId: "b" },
        { id: "dibujo", type: "path", x: 0, y: 500, w: 10, h: 10, points: [0, 0, 10, 10], stroke: "#1b1733", strokeWidth: 3 },
      ],
    })
    const before = await api().get(`/api/tasks/board/${boardId}`).set(owner.auth)
    const res = await api().post(`/api/boards/${boardId}/ai/whiteboard-tasks`).set(owner.auth).send({}).expect(200)

    expect(calls[0].content).toContain("N1 [nota] Confirmar bomba jueves 7:30")
    expect(calls[0].content).toContain("N2 [nota] ¿Probetas al laboratorio el mismo día?")
    expect(calls[0].content).toContain("N1 → N2")
    expect(calls[0].content).toContain("1 dibujos o imágenes")
    expect(res.body.tasks[0].sourceItemIds).toEqual(["a"])
    expect(res.body.tasks[1].dependsOn).toEqual([0])
    const after = await api().get(`/api/tasks/board/${boardId}`).set(owner.auth)
    expect(after.body).toHaveLength(before.body.length)
  })

  it("una pizarra sin texto no hace consultas, y quien solo mira no puede usarla", async () => {
    const calls = fakeAi(() => ({ tasks: [], note: "" }))
    const { owner, boardId } = await setup()
    await api().post(`/api/boards/${boardId}/ai/whiteboard-tasks`).set(owner.auth).send({}).expect(400)
    expect(calls).toHaveLength(0)

    const observer = await createUser()
    await Board.updateOne({ _id: boardId }, { $push: { observers: observer.id } })
    await api().post(`/api/boards/${boardId}/ai/whiteboard-tasks`).set(observer.auth).send({}).expect(403)
  })
})
