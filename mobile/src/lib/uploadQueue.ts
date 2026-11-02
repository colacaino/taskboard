import { useSyncExternalStore } from "react"
import { Platform } from "react-native"
import { Directory, File, Paths } from "expo-file-system"
import { ApiError, api } from "./api"
import { evidenceForm, type EvidencePhoto } from "./evidence"
import type { Task } from "./types"

export interface PendingUpload {
  id: string
  userId: string
  taskId: string
  boardId: string
  taskTitle: string
  photo: EvidencePhoto
  note: string
  queuedAt: string
  failed?: string
}

export const queueAvailable = Platform.OS !== "web"

const folder = () => new Directory(Paths.document, "evidencia-pendiente")
const queueFile = () => new File(folder(), "cola.json")

let items: PendingUpload[] = []
let loaded = false
let uploadingId: string | null = null
const listeners = new Set<() => void>()
const uploadedListeners = new Set<(task: Task) => void>()

const emit = () => listeners.forEach((listener) => listener())

const load = () => {
  if (loaded || !queueAvailable) return
  loaded = true
  try {
    const file = queueFile()
    if (file.exists) items = JSON.parse(file.textSync()) as PendingUpload[]
  } catch {
    items = []
  }
}

const save = () => {
  const dir = folder()
  dir.create({ intermediates: true, idempotent: true })
  queueFile().write(JSON.stringify(items))
}

const setItems = (next: PendingUpload[]) => {
  items = next
  save()
  emit()
}

const removeFile = (uri: string) => {
  try {
    const file = new File(uri)
    if (file.exists) file.delete()
  } catch {
  }
}

export const enqueueEvidence = (input: { userId: string; taskId: string; boardId: string; taskTitle: string; photo: EvidencePhoto; note: string }) => {
  load()
  const id = `pend-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  const dir = folder()
  dir.create({ intermediates: true, idempotent: true })
  const copy = new File(dir, `${id}.jpg`)
  new File(input.photo.uri).copySync(copy)
  const item: PendingUpload = { ...input, id, photo: { ...input.photo, uri: copy.uri }, queuedAt: new Date().toISOString() }
  setItems([...items, item])
  return item
}

const retryable = (error: unknown) => !(error instanceof ApiError) || error.status === 0 || error.status === 401 || error.status === 408 || error.status === 429 || error.status >= 500

let flushing: Promise<void> | null = null

export const flushQueue = (userId: string | undefined): Promise<void> => {
  if (!queueAvailable || !userId) return Promise.resolve()
  load()
  if (flushing) return flushing
  flushing = (async () => {
    for (const item of [...items]) {
      if (item.userId !== userId || item.failed) continue
      uploadingId = item.id
      emit()
      try {
        const form = await evidenceForm(item.photo, item.note)
        form.append("clientId", item.id)
        const { task } = await api.uploadEvidence(item.taskId, form)
        removeFile(item.photo.uri)
        setItems(items.filter((entry) => entry.id !== item.id))
        uploadedListeners.forEach((listener) => listener(task))
      } catch (error) {
        if (retryable(error)) break
        setItems(items.map((entry) => (entry.id === item.id ? { ...entry, failed: error instanceof ApiError ? error.message : "No se pudo subir." } : entry)))
      }
    }
  })().finally(() => {
    uploadingId = null
    flushing = null
    emit()
  })
  return flushing
}

export const retryUpload = (id: string, userId: string | undefined) => {
  load()
  setItems(items.map((entry) => (entry.id === id ? { ...entry, failed: undefined } : entry)))
  return flushQueue(userId)
}

export const discardUpload = (id: string) => {
  load()
  const item = items.find((entry) => entry.id === id)
  if (item) removeFile(item.photo.uri)
  setItems(items.filter((entry) => entry.id !== id))
}

export const isPending = (id: string) => items.some((entry) => entry.id === id)

export const onEvidenceUploaded = (listener: (task: Task) => void) => {
  uploadedListeners.add(listener)
  return () => {
    uploadedListeners.delete(listener)
  }
}

let snapshot: { items: PendingUpload[]; uploadingId: string | null } = { items, uploadingId }
const getSnapshot = () => {
  if (snapshot.items !== items || snapshot.uploadingId !== uploadingId) snapshot = { items, uploadingId }
  return snapshot
}
const subscribe = (listener: () => void) => {
  load()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePendingUploads = (userId: string | undefined, taskId?: string) => {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const mine = state.items.filter((item) => item.userId === userId && (!taskId || item.taskId === taskId))
  return { items: mine, uploadingId: state.uploadingId }
}
