import api from "./authAPI"
import type { AdminOverview, AdminUserDetail, AdminUserPayload, User } from "../types/Auth"

export type CompanyStatus = "pending" | "expired" | "revoked" | "active" | "read_only" | "closed"

export interface AdminCompany {
  id: string
  companyName: string
  contactName: string
  contactEmail: string
  status: CompanyStatus
  pilotDays: number
  maxMembers: number
  maxStorageMb: number
  invitedAt: string
  expiresAt: string
  emailStatus: "sent" | "not_sent"
  emailSentAt: string | null
  acceptedAt: string | null
  pilotEndsAt: string | null
  metrics: {
    members: number
    boards: number
    tasks: number
    evidence: number
    storageBytes: number
    activeMembers7d: number
    lastActivityAt: string | null
  } | null
  milestones: { firstBoardAt: string | null; firstEvidenceAt: string | null; returnedAfterWeek: boolean } | null
}

export interface AdminCapacity {
  database: { usedBytes: number | null; limitBytes: number }
  files: { usedBytes: number; limitBytes: number | null }
  emails: { sentToday: number; dailyLimit: number | null }
  records: { tasks: number; activity: number; notifications: number; chat: number }
  usage: { users: number; active7d: number; boards: number; personalBoards: number; sharedBoards: number }
}

export interface CompanyInvitationPreview {
  companyName: string
  contactEmail: string
  contactName: string
  pilotDays: number
  maxMembers: number
  expiresAt: string
  status: "pending" | "accepted" | "revoked" | "expired"
}

export const adminAPI = {
  listCompanies: async (): Promise<AdminCompany[]> => (await api.get("/admin/companies")).data,

  inviteCompany: async (payload: {
    companyName: string
    contactName?: string
    contactEmail: string
    pilotDays: number
    maxMembers: number
    maxStorageMb: number
  }): Promise<{ company: AdminCompany; link: string }> => (await api.post("/admin/companies", payload)).data,

  resendInvitation: async (id: string): Promise<{ company: AdminCompany; link: string }> => (await api.post(`/admin/companies/${id}/resend`)).data,

  revokeInvitation: async (id: string): Promise<AdminCompany> => (await api.post(`/admin/companies/${id}/revoke`)).data.company,

  deleteCompany: async (id: string, confirmName: string): Promise<AdminCompany> => (await api.delete(`/admin/companies/${id}`, { data: { confirmName } })).data.company,

  createPasswordLink: async (id: string): Promise<{ link: string; emailSent: boolean }> => (await api.post(`/admin/users/${id}/password-link`)).data,

  listActions: async (): Promise<Array<{ id: string; action: string; adminName: string; createdAt: string }>> => (await api.get("/admin/actions")).data,

  updatePilot: async (id: string, payload: { extendDays?: number; maxMembers?: number; maxStorageMb?: number; endNow?: boolean }): Promise<AdminCompany> =>
    (await api.patch(`/admin/companies/${id}/pilot`, payload)).data.company,

  getCapacity: async (): Promise<AdminCapacity> => (await api.get("/admin/capacity")).data,

  getSettings: async (): Promise<{ registrationOpen: boolean }> => (await api.get("/admin/settings")).data,

  updateSettings: async (payload: { registrationOpen: boolean }): Promise<{ registrationOpen: boolean }> => (await api.put("/admin/settings", payload)).data,

  getCompanyInvitation: async (token: string): Promise<CompanyInvitationPreview> => (await api.get(`/public/company-invitations/${token}`)).data,

  acceptCompanyInvitation: async (token: string): Promise<{ workspaceId: string }> => (await api.post(`/invitations/company/${token}/accept`)).data,


  getOverview: async (): Promise<AdminOverview> => {
    const response = await api.get("/admin/overview")
    return response.data
  },

  listUsers: async (params?: { q?: string; role?: string; status?: string }): Promise<User[]> => {
    const response = await api.get("/admin/users", { params })
    return response.data
  },

  getUserDetail: async (id: string): Promise<AdminUserDetail> => {
    const response = await api.get(`/admin/users/${id}/detail`)
    return response.data
  },

  createUser: async (payload: AdminUserPayload): Promise<User> => {
    const response = await api.post("/admin/users", payload)
    return response.data
  },

  updateUser: async (
    id: string,
    payload: Partial<AdminUserPayload> & { isVerified?: boolean; isActive?: boolean },
  ): Promise<User> => {
    const response = await api.put(`/admin/users/${id}`, payload)
    return response.data
  },

  deleteUser: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete(`/admin/users/${id}`)
    return response.data
  },

  sendNotification: async (payload: {
    title: string
    message: string
    userIds?: string[]
    sendToAll?: boolean
    kind?: "info" | "warning" | "success" | "admin"
  }): Promise<{ message: string; count: number }> => {
    const response = await api.post("/admin/notifications", payload)
    return response.data
  },
}
