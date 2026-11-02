import crypto from "crypto"
import fs from "fs/promises"
import path from "path"
import mongoose from "mongoose"
import { createReadStream } from "fs"
import type { Readable } from "stream"
import type { Response } from "express"
import { DeleteObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { Board } from "../models/Board"
import { Task } from "../models/Task"
import { Whiteboard } from "../models/Whiteboard"
import { Workspace } from "../models/Workspace"
import { getWorkspaceLimits } from "./planLimits"

export const uploadsDir = path.join(process.cwd(), "uploads")

export const s3Bucket = process.env.AWS_S3_BUCKET
export const s3Client =
  process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && s3Bucket
    ? new S3Client({
        region: process.env.AWS_REGION || "us-east-1",
        ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
      })
    : undefined

const storedName = (url: string) => {
  if (!url.startsWith("/uploads/")) return null
  const name = path.basename(url)
  return name && name !== "." && name !== ".." ? name : null
}

export const deleteStoredFiles = async (urls: Array<string | undefined>): Promise<void> => {
  await Promise.all(
    urls.filter(Boolean).map(async (url) => {
      try {
        const name = storedName(url!)
        if (!name) return
        if (s3Client && s3Bucket) await s3Client.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: name }))
        else await fs.unlink(path.join(uploadsDir, name))
      } catch (error: unknown) {
        if ((error as { code?: string })?.code !== "ENOENT") console.error("[storage] No se pudo borrar", url, error)
      }
    }),
  )
}

export const readStoredFile = async (url: string): Promise<Buffer | null> => {
  try {
    const name = storedName(url)
    if (!name) return null
    if (s3Client && s3Bucket) {
      const object = await s3Client.send(new GetObjectCommand({ Bucket: s3Bucket, Key: name }))
      return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : null
    }
    return await fs.readFile(path.join(uploadsDir, name))
  } catch {
    return null
  }
}

export const streamStoredFile = async (name: string, res: Response): Promise<void> => {
  const notFound = () => {
    if (!res.headersSent) res.status(404).json({ error: "Archivo no encontrado" })
    else res.destroy()
  }
  try {
    const stream: Readable =
      s3Client && s3Bucket
        ? ((await s3Client.send(new GetObjectCommand({ Bucket: s3Bucket, Key: name }))).Body as Readable)
        : createReadStream(path.join(uploadsDir, name))
    stream.once("error", notFound)
    stream.pipe(res)
  } catch {
    notFound()
  }
}

export const sha256 = (content: Buffer) => crypto.createHash("sha256").update(content).digest("hex")

export const fileSha256 = async (url: string) => {
  const content = await readStoredFile(url)
  return content ? sha256(content) : undefined
}

export const uploadedFileUrl = (file: Express.Multer.File & { key?: string }) => `/uploads/${file.key || file.filename}`

export const MAX_STORAGE_MB_WITHOUT_WORKSPACE = 100

export const getBoardsStorageBytes = async (filter: mongoose.FilterQuery<typeof Board>): Promise<number> => {
  const boards = await Board.find(filter).select("_id files.size").lean()
  const boardBytes = boards.reduce((sum, board) => sum + (board.files || []).reduce((acc, file) => acc + (file.size || 0), 0), 0)
  const [taskBytes] = await Task.aggregate<{ total: number }>([
    { $match: { board: { $in: boards.map((board) => board._id) } } },
    { $project: { files: { $concatArrays: [{ $ifNull: ["$evidence", []] }, { $ifNull: ["$attachments", []] }] } } },
    { $unwind: "$files" },
    { $group: { _id: null, total: { $sum: { $ifNull: ["$files.size", 0] } } } },
  ])
  const [whiteboardBytes] = await Whiteboard.aggregate<{ total: number }>([
    { $match: { board: { $in: boards.map((board) => board._id) } } },
    { $unwind: "$items" },
    { $match: { "items.type": "image" } },
    { $group: { _id: null, total: { $sum: { $ifNull: ["$items.size", 0] } } } },
  ])
  return boardBytes + (taskBytes?.total ?? 0) + (whiteboardBytes?.total ?? 0)
}

export const getWorkspaceStorageBytes = (workspaceId: mongoose.Types.ObjectId | string): Promise<number> => getBoardsStorageBytes({ workspaceId })

export const enforceStorageLimit = async (
  board: { owner: mongoose.Types.ObjectId; workspaceId?: mongoose.Types.ObjectId },
  file: Express.Multer.File & { key?: string },
): Promise<string | null> => {
  const { workspaceId } = board
  const workspace = workspaceId ? await Workspace.findById(workspaceId) : null
  if (!workspace) {
    const used = await getBoardsStorageBytes({ owner: board.owner, workspaceId: { $exists: false } })
    if (used + file.size > MAX_STORAGE_MB_WITHOUT_WORKSPACE * 1024 * 1024) {
      await deleteStoredFiles([uploadedFileUrl(file)])
      return `Límite de almacenamiento alcanzado (${MAX_STORAGE_MB_WITHOUT_WORKSPACE} MB fuera de un workspace)`
    }
    return null
  }
  const maxMb = getWorkspaceLimits(workspace).maxStorageMb
  if (!Number.isFinite(maxMb)) return null

  const used = await getWorkspaceStorageBytes(workspaceId as mongoose.Types.ObjectId)
  if (used + file.size > maxMb * 1024 * 1024) {
    await deleteStoredFiles([uploadedFileUrl(file)])
    return `Límite de almacenamiento alcanzado (${maxMb} MB en ${workspace.plan === "pilot" ? "el piloto" : `el plan ${workspace.plan}`})`
  }
  return null
}
