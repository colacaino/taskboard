import api from "./authAPI"

export interface Workspace {
    _id: string
    name: string
    slug: string
    description?: string
    owner: string
    plan: "free" | "pro" | "team" | "enterprise" | "pilot"
    pilotEndsAt?: string
    callerRole?: string
    boardCount?: number
    memberCount?: number
    stripeCustomerId?: string
    billingStatus?: "active" | "past_due" | "canceled" | "unpaid" | "trialing"
    billingProvider?: "stripe" | "mercadopago"
    trialEndsAt?: string
    trialUsedAt?: string
    paidUntil?: string
    limits?: {
        maxBoards: number
        maxMembers: number
        maxStorageMb: number
        maxAutomations: number
    }
}

export interface WorkspaceMember {
    _id: string
    workspace: string
    user: { _id: string; name: string; email: string; role: string }
    role: "workspace_owner" | "workspace_admin" | "member" | "guest"
    joinedAt: string
}

export interface WorkspaceInvitation {
    _id: string
    workspace: string | { _id: string; name: string; slug: string; plan: string }
    invitedBy: string | { _id: string; name: string; email: string }
    email?: string
    token: string
    role: string
    status: "pending" | "accepted" | "expired"
    expiresAt: string
    inviteLink?: string
}

export const workspaceAPI = {
    getMyWorkspaces: () => api.get<Workspace[]>("/workspaces").then((r) => r.data),
    create: (data: { name: string; description?: string }) =>
        api.post<Workspace>("/workspaces", data).then((r) => r.data),
    get: (id: string) => api.get<Workspace>(`/workspaces/${id}`).then((r) => r.data),
    update: (id: string, data: { name?: string; description?: string }) =>
        api.put<Workspace>(`/workspaces/${id}`, data).then((r) => r.data),
    delete: (id: string) => api.delete(`/workspaces/${id}`).then((r) => r.data),

    getMembers: (id: string) =>
        api.get<WorkspaceMember[]>(`/workspaces/${id}/members`).then((r) => r.data),
    removeMember: (workspaceId: string, memberId: string) =>
        api.delete(`/workspaces/${workspaceId}/members/${memberId}`).then((r) => r.data),
    updateMemberRole: (workspaceId: string, memberId: string, role: string) =>
        api.patch(`/workspaces/${workspaceId}/members/${memberId}/role`, { role }).then((r) => r.data),

    getInvitations: (id: string) =>
        api.get<WorkspaceInvitation[]>(`/workspaces/${id}/invitations`).then((r) => r.data),
    createInvitation: (id: string, data: { email?: string; role?: string; expiresInDays?: number }) =>
        api.post<{ invitation: WorkspaceInvitation; inviteLink: string; token: string }>(
            `/workspaces/${id}/invitations`,
            data,
        ).then((r) => r.data),
    revokeInvitation: (id: string, invitationId: string) =>
        api.delete(`/workspaces/${id}/invitations/${invitationId}`).then((r) => r.data),
    getInvitationByToken: (token: string) =>
        api.get<WorkspaceInvitation>(`/invitations/${token}`).then((r) => r.data),
    acceptInvitation: (token: string) =>
        api.post(`/invitations/${token}/accept`).then((r) => r.data),

    getLimits: (id: string) =>
        api.get(`/workspaces/${id}/limits`).then((r) => r.data),

    createSubscription: (id: string, targetPlan: string) =>
        api.post<{ url: string; provider?: string }>("/billing/checkout", { workspaceId: id, targetPlan }).then((r) => r.data),
    startTrial: (id: string) =>
        api.post<{ workspace: Workspace }>("/billing/trial", { workspaceId: id }).then((r) => r.data),
    cancelSubscription: (id: string) =>
        api.post<{ workspace: Workspace }>("/billing/cancel", { workspaceId: id }).then((r) => r.data),
    syncMercadoPago: (id: string) =>
        api.post<{ workspace: Workspace | null }>("/billing/mercadopago/sync", { workspaceId: id }).then((r) => r.data),
    getBillingPortal: (id: string) =>
        api.get<{ url: string }>(`/billing/portal/${id}`).then((r) => r.data),
    mockUpgrade: (id: string, targetPlan: string) =>
        api.post("/billing/mock-upgrade", { workspaceId: id, plan: targetPlan }).then((r) => r.data),

    getAnalytics: (id: string) =>
        api.get<WorkspaceAnalytics>(`/workspaces/${id}/analytics`).then((r) => r.data),

    downloadExport: async (id: string, type: "boards" | "tasks") => {
        const response = await api.get<Blob>(`/workspaces/${id}/export`, { params: { type }, responseType: "blob" })
        const url = URL.createObjectURL(response.data)
        const link = document.createElement("a")
        link.href = url
        link.download = `taskboard_${type}.csv`
        link.click()
        URL.revokeObjectURL(url)
    },
}

export interface WorkspaceAnalytics {
    totalMembers: number
    totalBoards: number
    totalTasks: number
    totalCompletedTasks: number
    completionRate: number
    totalActivity: number
}
