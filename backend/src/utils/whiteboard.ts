import { storedFromSignedUrl } from "./fileAccess"
import mongoose from "mongoose"
import type { Server, Socket } from "socket.io"
import { Whiteboard, type ILegacyStroke, type IWhiteboardItem, type WhiteboardItemType } from "../models/Whiteboard"
import logger from "./logger"
import { deleteStoredFiles } from "./storage"

export const MAX_ITEMS = 2000
const MAX_PATH_NUMBERS = 2000
const MAX_CHUNK = 400
const MAX_TEXT = 5000
const MAX_BATCH = 300
const COORD_LIMIT = 100_000
const MAX_SIZE = 20_000
const MAX_DOC_BYTES = 12 * 1024 * 1024

const ITEM_TYPES: WhiteboardItemType[] = ["path", "rect", "ellipse", "diamond", "line", "arrow", "sticky", "text", "image", "task"]
const SHAPES: WhiteboardItemType[] = ["rect", "ellipse", "diamond"]

type Ref = { toString: () => string }
interface BoardRoles {
  owner: Ref
  members: Ref[]
  observers: Ref[]
  supervisors?: Ref[]
  isPersonal?: boolean
}

export interface WhiteboardAccess {
  canDraw: boolean
  canClear: boolean
}

export const whiteboardAccess = (board: BoardRoles, userId: string): WhiteboardAccess => {
  const id = userId.toString()
  const isOwner = board.owner.toString() === id
  const isSupervisor = (board.supervisors || []).some((user) => user.toString() === id)
  const isMember = board.members.some((user) => user.toString() === id)
  return { canDraw: isOwner || isSupervisor || isMember, canClear: isOwner || isSupervisor }
}

export const refreshWhiteboardAccess = async (io: Server | undefined, board: BoardRoles & { _id: Ref }) => {
  if (!io) return
  const boardId = board._id.toString()
  const sockets = await io.in(`board:${boardId}`).fetchSockets()
  for (const socket of sockets) {
    const userId = socket.data.userId as string | undefined
    if (!userId) continue
    socket.data.whiteboard = { ...(socket.data.whiteboard || {}), [boardId]: whiteboardAccess(board, userId) }
  }
}

const isItemId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value)
const isColor = (value: unknown): value is string => typeof value === "string" && (/^#[0-9a-fA-F]{6}$/.test(value) || value === "transparent")
const num = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? Math.round(value * 10) / 10 : undefined

const imageSrc = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 500) return null
  const stored = storedFromSignedUrl(value)
  return stored && /\.(png|jpe?g|webp|gif)$/.test(stored) ? stored : null
}

const cleanPoints = (value: unknown, max: number, range = MAX_SIZE): number[] | undefined => {
  if (!Array.isArray(value) || value.length < 2 || value.length > max || value.length % 2 !== 0) return undefined
  const out: number[] = []
  for (const n of value) {
    const clean = num(n, -range, range)
    if (clean === undefined) return undefined
    out.push(clean)
  }
  return out
}

const FIELDS: Record<string, (value: unknown) => unknown> = {
  x: (v) => num(v, -COORD_LIMIT, COORD_LIMIT),
  y: (v) => num(v, -COORD_LIMIT, COORD_LIMIT),
  w: (v) => num(v, 0, MAX_SIZE),
  h: (v) => num(v, 0, MAX_SIZE),
  points: (v) => cleanPoints(v, MAX_PATH_NUMBERS),
  stroke: (v) => (isColor(v) ? v : undefined),
  fill: (v) => (isColor(v) ? v : undefined),
  strokeWidth: (v) => num(v, 1, 40),
  text: (v) => (typeof v === "string" && v.length <= MAX_TEXT ? v : undefined),
  fontSize: (v) => num(v, 8, 160),
  startId: (v) => (v === null || isItemId(v) ? v : undefined),
  endId: (v) => (v === null || isItemId(v) ? v : undefined),
}
const EDITABLE = Object.keys(FIELDS)

export const cleanPatch = (input: unknown): Partial<IWhiteboardItem> | null => {
  if (!input || typeof input !== "object") return null
  const patch: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!EDITABLE.includes(key)) return null
    const clean = FIELDS[key](value)
    if (clean === undefined) return null
    patch[key] = clean
  }
  return Object.keys(patch).length ? (patch as Partial<IWhiteboardItem>) : null
}

export const cleanItem = (input: unknown, userId: string): IWhiteboardItem | null => {
  if (!input || typeof input !== "object") return null
  const raw = input as Record<string, unknown>
  const type = raw.type as WhiteboardItemType
  if (!isItemId(raw.id) || !ITEM_TYPES.includes(type)) return null

  const item: Record<string, unknown> = { id: raw.id, type, user: userId, createdAt: new Date() }
  const take = (key: string, required: boolean, fallback?: unknown) => {
    if (raw[key] === undefined || raw[key] === null) {
      if (required) return false
      if (fallback !== undefined) item[key] = fallback
      return true
    }
    const clean = FIELDS[key](raw[key])
    if (clean === undefined) return false
    item[key] = clean
    return true
  }

  if (!["x", "y", "w", "h"].every((key) => take(key, true))) return null

  let ok = true
  if (type === "path") ok = take("points", true) && take("stroke", true) && take("strokeWidth", true)
  else if (type === "line" || type === "arrow")
    ok = take("points", true) && (item.points as number[]).length === 4 && take("stroke", true) && take("strokeWidth", true) && take("startId", false) && take("endId", false)
  else if (SHAPES.includes(type))
    ok = take("stroke", true) && take("fill", false, "transparent") && take("strokeWidth", true) && take("text", false, "") && take("fontSize", false, 18)
  else if (type === "sticky") ok = take("fill", true) && take("text", false, "") && take("fontSize", false, 20)
  else if (type === "text") ok = take("stroke", true) && take("text", false, "") && take("fontSize", false, 20)
  else if (type === "image") {
    ok = imageSrc(raw.src) !== null && (raw.size === undefined || num(raw.size, 0, 50 * 1024 * 1024) !== undefined)
    if (ok) {
      item.src = imageSrc(raw.src) as string
      if (raw.size !== undefined) item.size = raw.size
    }
  } else if (type === "task") {
    ok = typeof raw.taskId === "string" && mongoose.Types.ObjectId.isValid(raw.taskId)
    if (ok) item.taskId = raw.taskId
  }
  return ok ? (item as unknown as IWhiteboardItem) : null
}

const legacyToItems = (strokes: ILegacyStroke[]): IWhiteboardItem[] =>
  strokes
    .filter((stroke) => Array.isArray(stroke.points) && stroke.points.length >= 2)
    .map((stroke) => {
      const xs = stroke.points.filter((_, i) => i % 2 === 0)
      const ys = stroke.points.filter((_, i) => i % 2 === 1)
      const x = Math.min(...xs)
      const y = Math.min(...ys)
      return {
        id: stroke.id,
        type: "path",
        user: stroke.user.toString(),
        x,
        y,
        w: Math.max(...xs) - x,
        h: Math.max(...ys) - y,
        points: stroke.points.map((n, i) => Math.round((n - (i % 2 === 0 ? x : y)) * 10) / 10),
        stroke: stroke.color,
        strokeWidth: stroke.width,
        createdAt: stroke.createdAt,
      }
    })

export const loadWhiteboardItems = async (boardId: Ref): Promise<{ items: IWhiteboardItem[]; updatedAt: Date | null }> => {
  const doc = await Whiteboard.findOne({ board: boardId }).lean()
  if (!doc) return { items: [], updatedAt: null }
  if (doc.strokes?.length) {
    const items = [...legacyToItems(doc.strokes), ...(doc.items || [])]
    await Whiteboard.collection.updateOne({ _id: doc._id }, { $set: { items }, $unset: { strokes: "" } })
    return { items, updatedAt: doc.updatedAt }
  }
  return { items: doc.items || [], updatedAt: doc.updatedAt }
}

export const deleteWhiteboards = async (boardIds: Ref[]) => {
  if (!boardIds.length) return
  const docs = await Whiteboard.find({ board: { $in: boardIds } }).select("items").lean()
  await deleteStoredFiles(docs.flatMap((doc) => (doc.items || []).filter((item) => item.type === "image").map((item) => item.src)))
  await Whiteboard.deleteMany({ board: { $in: boardIds } })
}

const queues = new Map<string, Promise<unknown>>()
const enqueue = <T>(boardId: string, task: () => Promise<T>): Promise<T> => {
  const previous = queues.get(boardId) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(task)
  queues.set(boardId, next)
  void next.finally(() => {
    if (queues.get(boardId) === next) queues.delete(boardId)
  })
  return next
}

const boardObjectId = (boardId: string) => new mongoose.Types.ObjectId(boardId)

const usage = async (boardId: string) => {
  const [row] = await Whiteboard.aggregate<{ count: number; bytes: number }>([
    { $match: { board: boardObjectId(boardId) } },
    { $project: { count: { $size: { $ifNull: ["$items", []] } }, bytes: { $bsonSize: "$$ROOT" } } },
  ])
  return row ?? { count: 0, bytes: 0 }
}

type Ack = (result: { ok: boolean; error?: string }) => void
const FULL = "La pizarra está llena. Borra elementos que ya no uses para seguir agregando."

export const registerWhiteboardHandlers = (socket: Socket) => {
  const accessFor = (boardId: unknown): WhiteboardAccess | null => {
    if (typeof boardId !== "string" || !socket.rooms.has(`board:${boardId}`)) return null
    return (socket.data.whiteboard as Record<string, WhiteboardAccess> | undefined)?.[boardId] ?? null
  }
  const editable = (boardId: unknown): boardId is string => Boolean(accessFor(boardId)?.canDraw)
  const room = (boardId: string) => `board:${boardId}`
  const userId = () => socket.data.userId as string
  const userName = () => socket.data.userName as string
  const viewing = (): Set<string> => (socket.data.wbViewing ??= new Set<string>())
  const reply = (ack: unknown, result: { ok: boolean; error?: string }) => {
    if (typeof ack === "function") (ack as Ack)(result)
  }
  const fail = (ack: unknown, error: unknown, what: string) => {
    logger.error(`Error al ${what} en la pizarra:`, error)
    reply(ack, { ok: false, error: "No se pudo guardar el cambio en la pizarra" })
  }

  socket.on("wb:join", async (payload: { boardId?: string }, ack?: unknown) => {
    const boardId = payload?.boardId
    if (!accessFor(boardId)) return
    viewing().add(boardId as string)
    socket.to(room(boardId as string)).emit("wb:presence", { user: userId(), name: userName(), here: true })
    if (typeof ack !== "function") return
    const sockets = await socket.nsp.in(room(boardId as string)).fetchSockets()
    const people = new Map<string, string>()
    for (const other of sockets) {
      if ((other.data.wbViewing as Set<string> | undefined)?.has(boardId as string)) people.set(other.data.userId, other.data.userName)
    }
    ;(ack as (people: Array<{ user: string; name: string }>) => void)([...people].map(([user, name]) => ({ user, name })))
  })

  const announceLeave = async (boardId: string) => {
    const sockets = await socket.nsp.in(room(boardId)).fetchSockets()
    const stillHere = sockets.some(
      (other) => other.id !== socket.id && other.data.userId === userId() && (other.data.wbViewing as Set<string> | undefined)?.has(boardId),
    )
    if (!stillHere) socket.to(room(boardId)).emit("wb:presence", { user: userId(), name: userName(), here: false })
  }

  const leave = (boardId: unknown) => {
    if (typeof boardId !== "string" || !viewing().delete(boardId)) return
    void announceLeave(boardId)
  }
  socket.on("wb:leave", (payload: { boardId?: string }) => leave(payload?.boardId))
  socket.on("board:leave", (boardId: unknown) => leave(boardId))
  socket.on("disconnecting", () => {
    for (const boardId of viewing()) void announceLeave(boardId)
  })

  socket.on("wb:cursor", (payload: { boardId?: string; x?: unknown; y?: unknown }) => {
    if (!accessFor(payload?.boardId)) return
    const x = num(payload.x, -COORD_LIMIT, COORD_LIMIT)
    const y = num(payload.y, -COORD_LIMIT, COORD_LIMIT)
    if (x === undefined || y === undefined) return
    socket.volatile.to(room(payload.boardId as string)).emit("wb:cursor", { user: userId(), name: userName(), x, y })
  })

  socket.on("wb:select", (payload: { boardId?: string; ids?: unknown; editing?: unknown }) => {
    if (!accessFor(payload?.boardId) || !Array.isArray(payload.ids)) return
    const ids = payload.ids.filter(isItemId).slice(0, MAX_BATCH)
    socket.to(room(payload.boardId as string)).emit("wb:select", { user: userId(), name: userName(), ids, editing: payload.editing === true })
  })

  socket.on("wb:draw", (payload: { boardId?: string; stroke?: { id?: unknown; color?: unknown; width?: unknown; points?: unknown } }) => {
    if (!editable(payload?.boardId)) return
    const stroke = payload.stroke
    const points = cleanPoints(stroke?.points, MAX_CHUNK, COORD_LIMIT)
    const width = num(stroke?.width, 1, 40)
    if (!stroke || !isItemId(stroke.id) || !isColor(stroke.color) || !points || width === undefined) return
    socket.volatile.to(room(payload.boardId)).emit("wb:draw", { id: stroke.id, color: stroke.color, width, points, user: userId() })
  })

  socket.on("wb:add", async (payload: { boardId?: string; items?: unknown }, ack?: unknown) => {
    const boardId = payload?.boardId
    if (!editable(boardId) || !Array.isArray(payload.items) || !payload.items.length || payload.items.length > MAX_BATCH) return reply(ack, { ok: false })
    const items = payload.items.map((item) => cleanItem(item, userId()))
    if (items.some((item) => !item)) return reply(ack, { ok: false, error: "Hay elementos que no se pueden guardar" })
    const clean = items as IWhiteboardItem[]
    try {
      const result = await enqueue(boardId, async () => {
        const { count, bytes } = await usage(boardId)
        if (count + clean.length > MAX_ITEMS || bytes > MAX_DOC_BYTES) return false
        const ids = clean.map((item) => item.id)
        await Whiteboard.collection.updateOne({ board: boardObjectId(boardId) }, { $pull: { items: { id: { $in: ids } } } } as never)
        await Whiteboard.collection.updateOne(
          { board: boardObjectId(boardId) },
          { $push: { items: { $each: clean } }, $set: { updatedAt: new Date() } } as never,
          { upsert: true },
        )
        return true
      })
      if (!result) return reply(ack, { ok: false, error: FULL })
      socket.to(room(boardId)).emit("wb:add", { items: clean, user: userId() })
      reply(ack, { ok: true })
    } catch (error) {
      fail(ack, error, "agregar elementos")
    }
  })

  const cleanChanges = (value: unknown) => {
    if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) return null
    const changes: Array<{ id: string; patch: Partial<IWhiteboardItem> }> = []
    for (const change of value as Array<{ id?: unknown; patch?: unknown }>) {
      const patch = cleanPatch(change?.patch)
      if (!isItemId(change?.id) || !patch) return null
      changes.push({ id: change.id, patch })
    }
    return changes
  }

  socket.on("wb:preview", (payload: { boardId?: string; changes?: unknown }) => {
    if (!editable(payload?.boardId)) return
    const changes = cleanChanges(payload.changes)
    if (changes) socket.volatile.to(room(payload.boardId)).emit("wb:preview", { changes, user: userId() })
  })

  socket.on("wb:update", async (payload: { boardId?: string; changes?: unknown }, ack?: unknown) => {
    const boardId = payload?.boardId
    if (!editable(boardId)) return reply(ack, { ok: false })
    const changes = cleanChanges(payload.changes)
    if (!changes) return reply(ack, { ok: false, error: "Cambio no válido" })
    try {
      const grows = changes.some(({ patch }) => patch.text !== undefined || patch.points !== undefined)
      const result = await enqueue(boardId, async () => {
        if (grows && (await usage(boardId)).bytes > MAX_DOC_BYTES) return false
        await Whiteboard.collection.bulkWrite(
          changes.map(({ id, patch }) => ({
            updateOne: {
              filter: { board: boardObjectId(boardId) },
              update: { $set: { ...Object.fromEntries(Object.entries(patch).map(([key, value]) => [`items.$[el].${key}`, value])), updatedAt: new Date() } },
              arrayFilters: [{ "el.id": id }],
            },
          })),
        )
        return true
      })
      if (!result) return reply(ack, { ok: false, error: FULL })
      socket.to(room(boardId)).emit("wb:update", { changes, user: userId() })
      reply(ack, { ok: true })
    } catch (error) {
      fail(ack, error, "actualizar elementos")
    }
  })

  socket.on("wb:delete", async (payload: { boardId?: string; ids?: unknown }, ack?: unknown) => {
    const boardId = payload?.boardId
    if (!editable(boardId) || !Array.isArray(payload.ids)) return reply(ack, { ok: false })
    const ids = payload.ids.filter(isItemId).slice(0, MAX_BATCH)
    if (!ids.length) return reply(ack, { ok: false })
    try {
      await enqueue(boardId, () =>
        Whiteboard.collection.updateOne({ board: boardObjectId(boardId) }, { $pull: { items: { id: { $in: ids } } }, $set: { updatedAt: new Date() } } as never),
      )
      socket.to(room(boardId)).emit("wb:delete", { ids, user: userId() })
      reply(ack, { ok: true })
    } catch (error) {
      fail(ack, error, "borrar elementos")
    }
  })

  socket.on("wb:reorder", async (payload: { boardId?: string; ids?: unknown; place?: unknown }, ack?: unknown) => {
    const boardId = payload?.boardId
    const place = payload?.place
    if (!editable(boardId) || !Array.isArray(payload.ids) || (place !== "front" && place !== "back")) return reply(ack, { ok: false })
    const ids = new Set(payload.ids.filter(isItemId).slice(0, MAX_BATCH))
    try {
      await enqueue(boardId, async () => {
        const doc = await Whiteboard.collection.findOne({ board: boardObjectId(boardId) }, { projection: { items: 1 } })
        const moving = ((doc?.items as IWhiteboardItem[] | undefined) ?? []).filter((item) => ids.has(item.id))
        if (!moving.length) return
        const filter = { board: boardObjectId(boardId) }
        await Whiteboard.collection.updateOne(filter, { $pull: { items: { id: { $in: [...ids] } } } } as never)
        await Whiteboard.collection.updateOne(filter, {
          $push: { items: place === "back" ? { $each: moving, $position: 0 } : { $each: moving } },
          $set: { updatedAt: new Date() },
        } as never)
      })
      socket.to(room(boardId)).emit("wb:reorder", { ids: [...ids], place, user: userId() })
      reply(ack, { ok: true })
    } catch (error) {
      fail(ack, error, "reordenar elementos")
    }
  })
}
