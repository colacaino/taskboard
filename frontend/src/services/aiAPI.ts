import { useEffect, useState } from "react"
import api from "./authAPI"

export interface AiQuota {
  limit: number
  remaining: number
}

export type AiProvider = "local" | "ollama" | "anthropic"

interface AiMeta {
  cached: boolean
  generatedAt: string
  engine: string
  provider: AiProvider
  quota: AiQuota | null
}

export interface BoardSummary extends AiMeta {
  summary: {
    headline: string
    progress: string
    highlights: string[]
    risks: { title: string; detail: string; taskIds: string[] }[]
    nextSteps: string[]
  }
}

export interface TaskProposal {
  title: string
  description: string
  checklist: string[]
  sourceItemIds: string[]
  dependsOn: number[]
}

export interface WhiteboardProposal extends AiMeta {
  tasks: TaskProposal[]
  note: string
}

export const aiAPI = {
  status: async (): Promise<{ enabled: boolean; provider: AiProvider; label: string }> => (await api.get("/boards/ai/status")).data,
  summary: async (boardId: string, force = false): Promise<BoardSummary> => (await api.post(`/boards/${boardId}/ai/summary`, { force })).data,
  whiteboardTasks: async (boardId: string, force = false): Promise<WhiteboardProposal> => (await api.post(`/boards/${boardId}/ai/whiteboard-tasks`, { force })).data,
}

let statusRequest: Promise<boolean> | null = null

export const useAiEnabled = () => {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    statusRequest ??= aiAPI.status().then(
      (status) => status.enabled,
      () => {
        statusRequest = null
        return false
      },
    )
    let alive = true
    void statusRequest.then((value) => alive && setEnabled(value))
    return () => {
      alive = false
    }
  }, [])
  return enabled
}
