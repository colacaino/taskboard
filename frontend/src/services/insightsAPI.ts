import api from "./authAPI"

export interface InsightsTask {
  _id: string
  title: string
  days: number
}

export interface BoardInsights {
  generatedAt: string
  totals: { tasks: number; open: number; done: number; overdue: number; unassigned: number }
  flow: {
    weeks: { start: string; created: number; finished: number }[]
    finished30: number
    finishedPrevious30: number
    leadTimeDays: number | null
    leadTimePreviousDays: number | null
  }
  review: {
    approved: number
    rejected: number
    rejectionRate: number | null
    medianHours: number | null
    waiting: InsightsTask[]
    waitingCount: number
  }
  time: {
    startedCount: number
    waitMedianHours: number | null
    activeMinutes: number
    notStartedCount: number
    notStarted: InsightsTask[]
    estimate: { tasks: number; estimatedMinutes: number; spentMinutes: number }
  }
  blocked: {
    count: number
    byKind: Record<"material" | "dependency" | "decision" | "other", number>
    tasks: (InsightsTask & { kind: "material" | "dependency" | "decision" | "other"; reason: string })[]
  }
  columns: { key: string; name: string; isDone: boolean; count: number; medianDays: number | null; oldest: InsightsTask[] }[]
  bottleneck: string | null
  workload: { _id: string; name: string; open: number; overdue: number; inReview: number; heavy: boolean }[]
  evidence: { required: number; requiredWithEvidence: number; doneWithEvidence: number; photos: number; fromField: number; withLocation: number; mocked: number }
  client: { pending: number; approved: number; rejected: number }
}

export const insightsAPI = {
  get: async (boardId: string): Promise<BoardInsights> => {
    const response = await api.get(`/boards/${boardId}/insights`)
    return response.data
  },
}
