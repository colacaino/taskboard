import React, { createContext, useContext, useEffect, useState, useCallback } from "react"
import { workspaceAPI, type Workspace } from "../services/workspaceAPI"
import { useAuth } from "./AuthContext"

interface WorkspaceContextValue {
    workspaces: Workspace[]
    activeWorkspace: Workspace | null
    setActiveWorkspace: (ws: Workspace) => void
    loading: boolean
    refresh: () => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { state: authState } = useAuth()
    const [workspaces, setWorkspaces] = useState<Workspace[]>([])
    const [activeWorkspace, setActiveWorkspaceState] = useState<Workspace | null>(null)
    const [loading, setLoading] = useState(true)

    const refresh = useCallback(async () => {
        if (!localStorage.getItem("token")) {
            setWorkspaces([])
            setActiveWorkspaceState(null)
            setLoading(false)
            return
        }
        setLoading(true)
        try {
            const list = await workspaceAPI.getMyWorkspaces()
            setWorkspaces(list)

            const savedId = localStorage.getItem("activeWorkspaceId")
            const saved = list.find((w) => w._id === savedId)
            if (saved) {
                setActiveWorkspaceState(saved)
            } else if (list.length > 0 && !activeWorkspace) {
                setActiveWorkspaceState(list[0])
                localStorage.setItem("activeWorkspaceId", list[0]._id)
            }
        } catch {
        } finally {
            setLoading(false)
        }
    }, []) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        refresh()
    }, [refresh, authState.token])

    const setActiveWorkspace = (ws: Workspace) => {
        setActiveWorkspaceState(ws)
        localStorage.setItem("activeWorkspaceId", ws._id)
    }

    return (
        <WorkspaceContext.Provider
            value={{ workspaces, activeWorkspace, setActiveWorkspace, loading, refresh }}
        >
            {children}
        </WorkspaceContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useWorkspace = (): WorkspaceContextValue => {
    const ctx = useContext(WorkspaceContext)
    if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider")
    return ctx
}
