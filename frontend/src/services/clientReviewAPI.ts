import api from "./authAPI"
import type { ClientReview, Task } from "../types/Task"

export interface ClientLinkInfo {
  _id: string
  clientName: string
  createdAt: string
  expiresAt: string
  revokedAt?: string
  usedAt?: string
  views: number
  lastViewedAt?: string
  active: boolean
}

export interface PublicClientReview {
  clientName: string
  requestedBy: string
  expiresAt: string
  answered: boolean
  board: { name: string; workspace?: string }
  task: {
    title: string
    description: string
    column: string
    dueDate?: string
    checklist: { label: string; done: boolean }[]
    supervisorReview?: string
    evidence: {
      name: string
      url: string
      mimeType?: string
      description?: string
      createdAt: string
      uploadedBy: string
      capture?: { source?: string; takenAt?: string; latitude?: number; longitude?: number; accuracy?: number }
    }[]
    clientReview?: Pick<ClientReview, "status" | "decidedBy" | "comment" | "decidedAt">
  }
}

export const clientReviewAPI = {
  createLink: async (taskId: string, clientName: string, days: number): Promise<{ url: string; link: ClientLinkInfo; task: Task }> =>
    (await api.post(`/tasks/${taskId}/client-link`, { clientName, days })).data,
  listLinks: async (taskId: string): Promise<ClientLinkInfo[]> => (await api.get(`/tasks/${taskId}/client-links`)).data,
  revokeLink: async (taskId: string, linkId: string): Promise<{ link: ClientLinkInfo; task: Task }> => (await api.delete(`/tasks/${taskId}/client-links/${linkId}`)).data,

  view: async (token: string): Promise<PublicClientReview> => (await api.get(`/public/client-review/${token}`)).data,
  decide: async (token: string, body: { decision: "approved" | "rejected"; name: string; comment: string }) =>
    (await api.post(`/public/client-review/${token}/decision`, body)).data as Pick<ClientReview, "status" | "decidedBy" | "comment" | "decidedAt">,
}
