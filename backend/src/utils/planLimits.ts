import type { WorkspacePlan, IPlanLimits } from "../models/Workspace"
import { Board } from "../models/Board"
import { WorkspaceMember } from "../models/WorkspaceMember"
import type { IWorkspace } from "../models/Workspace"

export const PLAN_LIMITS: Record<WorkspacePlan, IPlanLimits> = {
    free: {
        maxBoards: 3,
        maxMembers: 5,
        maxStorageMb: 100,
        maxAutomations: 2,
    },
    pro: {
        maxBoards: 20,
        maxMembers: 20,
        maxStorageMb: 2_000,
        maxAutomations: 20,
    },
    team: {
        maxBoards: 100,
        maxMembers: 100,
        maxStorageMb: 10_000,
        maxAutomations: 100,
    },
    enterprise: {
        maxBoards: Infinity,
        maxMembers: Infinity,
        maxStorageMb: Infinity,
        maxAutomations: Infinity,
    },
    pilot: {
        maxBoards: 50,
        maxMembers: 25,
        maxStorageMb: 1024,
        maxAutomations: 50,
    },
}

export const PILOT_ENDED_MESSAGE = "El piloto de esta empresa terminó. Pueden ver y descargar todo, pero no agregar ni cambiar información. Para continuar, habla con quien los invitó."

export const isPilotReadOnly = (workspace: { plan?: string; pilotEndsAt?: Date | null } | null | undefined, now = Date.now()): boolean =>
    workspace?.plan === "pilot" && Boolean(workspace.pilotEndsAt) && (workspace.pilotEndsAt as Date).getTime() <= now

const planLabel = (workspace: { plan: string }) => (workspace.plan === "pilot" ? "el piloto" : `plan ${workspace.plan}`)

export function getWorkspaceLimits(workspace: Pick<IWorkspace, "plan" | "planLimits">): IPlanLimits {
    if (workspace.plan === "pilot" && workspace.planLimits) return workspace.planLimits
    return PLAN_LIMITS[workspace.plan] ?? PLAN_LIMITS.free
}

export async function checkBoardLimit(workspace: IWorkspace): Promise<string | null> {
    if (isPilotReadOnly(workspace)) return PILOT_ENDED_MESSAGE
    const limits = getWorkspaceLimits(workspace)
    if (!isFinite(limits.maxBoards)) return null
    const count = await Board.countDocuments({ workspaceId: workspace._id })
    if (count >= limits.maxBoards) {
        return `Límite de tableros alcanzado (${limits.maxBoards} máx. en ${planLabel(workspace)})`
    }
    return null
}

export async function checkMemberLimit(workspace: IWorkspace): Promise<string | null> {
    if (isPilotReadOnly(workspace)) return PILOT_ENDED_MESSAGE
    const limits = getWorkspaceLimits(workspace)
    if (!isFinite(limits.maxMembers)) return null
    const count = await WorkspaceMember.countDocuments({ workspace: workspace._id })
    if (count >= limits.maxMembers) {
        return `Límite de miembros alcanzado (${limits.maxMembers} máx. en ${planLabel(workspace)})`
    }
    return null
}

export async function checkAutomationLimit(
    workspace: IWorkspace,
    currentAutomationCount: number,
): Promise<string | null> {
    const limits = getWorkspaceLimits(workspace)
    if (!isFinite(limits.maxAutomations)) return null
    if (currentAutomationCount >= limits.maxAutomations) {
        return `Límite de automatizaciones alcanzado (${limits.maxAutomations} máx. en ${planLabel(workspace)})`
    }
    return null
}
