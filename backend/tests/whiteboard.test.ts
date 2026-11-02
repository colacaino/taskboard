import fs from "fs"
import path from "path"
import type { AddressInfo } from "net"
import mongoose from "mongoose"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { io as connect, type Socket } from "socket.io-client"
import { httpServer } from "../src/app"
import { Board } from "../src/models/Board"
import { Whiteboard } from "../src/models/Whiteboard"
import { Workspace } from "../src/models/Workspace"
import { api, createBoard, createUser } from "./helpers"

let url = ""
const sockets: Socket[] = []

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
})

afterAll(async () => {
  for (const socket of sockets) socket.disconnect()
  await new Promise<void>((resolve) => httpServer.close(() => resolve()))
})

const joinBoard = async (token: string, boardId: string) => {
  const socket = connect(url, { auth: { token }, transports: ["websocket"], forceNew: true })
  sockets.push(socket)
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve)
    socket.once("connect_error", reject)
  })
  socket.emit("board:join", boardId)
  await new Promise((resolve) => setTimeout(resolve, 150))
  return socket
}

const nextEvent = <T>(socket: Socket, event: string, timeoutMs = 1500) =>
  new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs)
    socket.once(event, (payload: T) => {
      clearTimeout(timer)
      resolve(payload)
    })
  })

const send = (socket: Socket, event: string, payload: unknown) =>
  socket.timeout(1500).emitWithAck(event, payload).catch(() => null) as Promise<{ ok: boolean; error?: string } | null>

const sticky = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "sticky", x: 100, y: 80, w: 200, h: 200, fill: "#fff1a8", text: "Idea", fontSize: 20, ...extra })

const setup = async () => {
  const owner = await createUser()
  const member = await createUser()
  const created = await createBoard(owner.auth)
  const boardId = created.body._id as string
  await api().post("/api/boards/join").set(member.auth).send({ boardId, password: "clave123" }).expect(200)
  return { owner, member, boardId }
}

const savedItems = async (boardId: string, auth: Record<string, string>) => (await api().get(`/api/boards/${boardId}/whiteboard`).set(auth).expect(200)).body.items

describe("pizarra en tiempo real", () => {
  it("en un piloto terminado se puede mirar, pero no dibujar", async () => {
    const owner = await createUser()
    const workspace = await api().get("/api/workspaces").set(owner.auth).expect(200)
    const workspaceId = workspace.body[0]._id as string
    await Workspace.updateOne({ _id: workspaceId }, { plan: "pilot", pilotEndsAt: new Date(Date.now() - 1000) })
    const board = await Board.create({ name: "Terminado", owner: owner.id, members: [owner.id], workspaceId, boardType: "team", password: "clave123", columns: [] })
    const socket = await joinBoard(owner.token, board._id.toString())
    const answer = await send(socket, "wb:add", { boardId: board._id.toString(), items: [sticky("nota-final")] })
    expect(answer?.ok).toBeFalsy()
    expect(await savedItems(board._id.toString(), owner.auth)).toEqual([])
  })


  it("crea, edita y borra elementos para todas las personas del tablero", async () => {
    const { owner, member, boardId } = await setup()
    const ownerSocket = await joinBoard(owner.token, boardId)
    const memberSocket = await joinBoard(member.token, boardId)

    const added = nextEvent<{ items: Array<{ id: string; user: string }>; user: string }>(ownerSocket, "wb:add")
    expect(await send(memberSocket, "wb:add", { boardId, items: [sticky("nota-1"), { id: "caja", type: "rect", x: 400, y: 80, w: 180, h: 120, stroke: "#1b1733", strokeWidth: 4 }] })).toEqual({ ok: true })
    const received = await added
    expect(received?.user).toBe(member.id)
    expect(received?.items.map((item) => item.id)).toEqual(["nota-1", "caja"])

    expect(
      (await send(memberSocket, "wb:add", { boardId, items: [{ id: "flecha", type: "arrow", x: 300, y: 180, w: 100, h: 0, points: [0, 0, 100, 0], stroke: "#4a2bd6", strokeWidth: 3, startId: "nota-1", endId: "caja" }] }))?.ok,
    ).toBe(true)

    const preview = nextEvent<{ changes: Array<{ id: string }> }>(ownerSocket, "wb:preview")
    memberSocket.emit("wb:preview", { boardId, changes: [{ id: "nota-1", patch: { x: 150 } }] })
    expect((await preview)?.changes[0].id).toBe("nota-1")
    expect((await savedItems(boardId, owner.auth))[0].x).toBe(100)

    const updated = nextEvent<{ changes: Array<{ id: string; patch: Record<string, unknown> }> }>(ownerSocket, "wb:update")
    expect((await send(memberSocket, "wb:update", { boardId, changes: [{ id: "nota-1", patch: { x: 160, y: 90, text: "Idea final" } }] }))?.ok).toBe(true)
    expect((await updated)?.changes[0].patch).toEqual({ x: 160, y: 90, text: "Idea final" })

    let items = await savedItems(boardId, owner.auth)
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ id: "nota-1", type: "sticky", x: 160, y: 90, text: "Idea final", user: member.id })
    expect(items[2]).toMatchObject({ id: "flecha", startId: "nota-1", endId: "caja" })

    expect((await send(ownerSocket, "wb:reorder", { boardId, ids: ["caja"], place: "back" }))?.ok).toBe(true)
    items = await savedItems(boardId, owner.auth)
    expect(items.map((item: { id: string }) => item.id)).toEqual(["caja", "nota-1", "flecha"])

    const deleted = nextEvent<{ ids: string[] }>(memberSocket, "wb:delete")
    expect((await send(ownerSocket, "wb:delete", { boardId, ids: ["nota-1"] }))?.ok).toBe(true)
    expect((await deleted)?.ids).toEqual(["nota-1"])
    expect((await savedItems(boardId, owner.auth)).map((item: { id: string }) => item.id)).toEqual(["caja", "flecha"])
  })

  it("guarda los cambios en orden aunque lleguen seguidos", async () => {
    const { owner, boardId } = await setup()
    const socket = await joinBoard(owner.token, boardId)
    socket.emit("wb:add", { boardId, items: [sticky("rapida")] })
    socket.emit("wb:update", { boardId, changes: [{ id: "rapida", patch: { x: 999 } }] })
    expect((await send(socket, "wb:update", { boardId, changes: [{ id: "rapida", patch: { text: "Movida" } }] }))?.ok).toBe(true)
    expect((await savedItems(boardId, owner.auth))[0]).toMatchObject({ x: 999, text: "Movida" })
  })

  it("rechaza elementos y cambios inválidos sin retransmitirlos", async () => {
    const { owner, member, boardId } = await setup()
    const ownerSocket = await joinBoard(owner.token, boardId)
    const memberSocket = await joinBoard(member.token, boardId)

    const received = nextEvent(ownerSocket, "wb:add", 700)
    const invalid = [
      sticky("color-malo", { fill: "url(javascript:alert(1))" }),
      sticky("sin-numero", { x: "cien" }),
      { id: "tipo-raro", type: "iframe", x: 0, y: 0, w: 10, h: 10 },
      { id: "imagen-ajena", type: "image", x: 0, y: 0, w: 100, h: 100, src: "https://malo.example.com/x.png" },
      { id: "imagen-svg", type: "image", x: 0, y: 0, w: 100, h: 100, src: "/uploads/1-abc.svg" },
      { id: "linea-rota", type: "arrow", x: 0, y: 0, w: 10, h: 10, points: [0, 0, 1], stroke: "#1b1733", strokeWidth: 3 },
      { id: "id con espacios", type: "sticky", x: 0, y: 0, w: 10, h: 10, fill: "#fff1a8" },
      sticky("texto-enorme", { text: "x".repeat(6000) }),
    ]
    for (const item of invalid) expect((await send(memberSocket, "wb:add", { boardId, items: [item] }))?.ok).toBe(false)
    expect(await received).toBeNull()

    expect((await send(memberSocket, "wb:add", { boardId, items: [sticky("buena")] }))?.ok).toBe(true)
    for (const patch of [{ type: "image" }, { user: owner.id }, { src: "/uploads/1-a.png" }, { x: Infinity }]) {
      expect((await send(memberSocket, "wb:update", { boardId, changes: [{ id: "buena", patch }] }))?.ok).toBe(false)
    }
    expect((await savedItems(boardId, owner.auth))[0]).toMatchObject({ type: "sticky", user: member.id })
  })

  it("los observadores miran pero no editan, y quien no es del tablero no recibe nada", async () => {
    const { owner, boardId } = await setup()
    const observer = await createUser()
    const stranger = await createUser()
    await Board.updateOne({ _id: boardId }, { $push: { observers: observer.id } })

    const ownerSocket = await joinBoard(owner.token, boardId)
    const observerSocket = await joinBoard(observer.token, boardId)
    const strangerSocket = await joinBoard(stranger.token, boardId)

    const fromObserver = nextEvent(ownerSocket, "wb:add", 600)
    expect((await send(observerSocket, "wb:add", { boardId, items: [sticky("del-observador")] }))?.ok).toBe(false)
    expect(await fromObserver).toBeNull()

    const toStranger = nextEvent(strangerSocket, "wb:add", 600)
    const toObserver = nextEvent<{ items: Array<{ id: string }> }>(observerSocket, "wb:add")
    await send(ownerSocket, "wb:add", { boardId, items: [sticky("del-dueno")] })
    expect((await toObserver)?.items[0].id).toBe("del-dueno")
    expect(await toStranger).toBeNull()

    const view = await api().get(`/api/boards/${boardId}/whiteboard`).set(observer.auth).expect(200)
    expect(view.body).toMatchObject({ canDraw: false, canClear: false })
    await api().get(`/api/boards/${boardId}/whiteboard`).set(stranger.auth).expect(403)
  })

  it("si el dueño pasa a alguien a observador, deja de poder editar sin reconectarse", async () => {
    const { owner, member, boardId } = await setup()
    await joinBoard(owner.token, boardId)
    const memberSocket = await joinBoard(member.token, boardId)

    await api().post(`/api/boards/${boardId}/observers`).set(owner.auth).send({ memberId: member.id, observer: true }).expect(200)
    expect((await send(memberSocket, "wb:add", { boardId, items: [sticky("ya-no")] }))?.ok).toBe(false)

    await api().post(`/api/boards/${boardId}/observers`).set(owner.auth).send({ memberId: member.id, observer: false }).expect(200)
    expect((await send(memberSocket, "wb:add", { boardId, items: [sticky("de-nuevo")] }))?.ok).toBe(true)
  })

  it("muestra quién está mirando la pizarra y avisa cuando alguien se va", async () => {
    const { owner, member, boardId } = await setup()
    const ownerSocket = await joinBoard(owner.token, boardId)
    const memberSocket = await joinBoard(member.token, boardId)

    const arrived = nextEvent<{ user: string; here: boolean }>(memberSocket, "wb:presence")
    const people = await ownerSocket.timeout(1500).emitWithAck("wb:join", { boardId })
    expect(people).toEqual([{ user: owner.id, name: expect.any(String) }])
    expect(await arrived).toMatchObject({ user: owner.id, here: true })

    const both = await memberSocket.timeout(1500).emitWithAck("wb:join", { boardId })
    expect(both.map((person: { user: string }) => person.user).sort()).toEqual([owner.id, member.id].sort())

    const left = nextEvent<{ user: string; here: boolean }>(ownerSocket, "wb:presence")
    memberSocket.emit("wb:leave", { boardId })
    expect(await left).toMatchObject({ user: member.id, here: false })
  })

  it("convierte los trazos del formato anterior al abrir la pizarra", async () => {
    const { owner, boardId } = await setup()
    await Whiteboard.collection.insertOne({
      board: new mongoose.Types.ObjectId(boardId),
      strokes: [{ id: "viejo", user: new mongoose.Types.ObjectId(owner.id), color: "#4a2bd6", width: 6, points: [100, 100, 220, 180, 400, 260], createdAt: new Date() }],
    })
    const items = await savedItems(boardId, owner.auth)
    expect(items).toEqual([
      expect.objectContaining({ id: "viejo", type: "path", x: 100, y: 100, w: 300, h: 160, points: [0, 0, 120, 80, 300, 160], stroke: "#4a2bd6", strokeWidth: 6 }),
    ])
    const doc = await Whiteboard.collection.findOne({ board: new mongoose.Types.ObjectId(boardId) })
    expect(doc?.strokes).toBeUndefined()
  })

  it("sube imágenes para la pizarra solo a quien puede editarla", async () => {
    const { owner, member, boardId } = await setup()
    const observer = await createUser()
    await Board.updateOne({ _id: boardId }, { $push: { observers: observer.id } })
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

    const res = await api().post(`/api/boards/${boardId}/whiteboard/images`).set(member.auth).attach("image", png, { filename: "captura.png", contentType: "image/png" }).expect(201)
    expect(res.body.url).toMatch(/^\/files\/\d+-[a-f0-9]{24}\.png\?exp=/)
    const file = path.join(process.cwd(), "uploads", path.basename(res.body.url.split("?")[0]))
    expect(fs.existsSync(file)).toBe(true)

    await api().post(`/api/boards/${boardId}/whiteboard/images`).set(member.auth).attach("image", png, { filename: "image", contentType: "image/png" }).expect(201)

    await api().post(`/api/boards/${boardId}/whiteboard/images`).set(observer.auth).attach("image", png, { filename: "x.png", contentType: "image/png" }).expect(403)
    const bad = await api().post(`/api/boards/${boardId}/whiteboard/images`).set(member.auth).attach("image", Buffer.from("<svg/>"), { filename: "x.svg", contentType: "image/svg+xml" }).expect(415)
    expect(bad.body.error).toMatch(/PNG, JPG, WEBP o GIF/)

    const socket = await joinBoard(member.token, boardId)
    expect((await send(socket, "wb:add", { boardId, items: [{ id: "foto", type: "image", x: 0, y: 0, w: 1, h: 1, src: res.body.url, size: png.length }] }))?.ok).toBe(true)
    await api().delete(`/api/boards/${boardId}/whiteboard`).set(owner.auth).expect(200)
    expect(fs.existsSync(file)).toBe(false)
  })

  it("solo el dueño o un supervisor limpia la pizarra", async () => {
    const { owner, member, boardId } = await setup()
    const memberSocket = await joinBoard(member.token, boardId)
    await send(memberSocket, "wb:add", { boardId, items: [sticky("nota")] })

    await api().delete(`/api/boards/${boardId}/whiteboard`).set(member.auth).expect(403)

    const cleared = nextEvent(memberSocket, "wb:clear")
    await api().delete(`/api/boards/${boardId}/whiteboard`).set(owner.auth).expect(200)
    expect(await cleared).not.toBeNull()
    expect(await savedItems(boardId, owner.auth)).toHaveLength(0)
  })
})
