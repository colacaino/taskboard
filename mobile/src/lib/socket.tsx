import { createContext, useContext, useEffect, useMemo } from "react"
import type React from "react"
import { io, type Socket } from "socket.io-client"
import { BASE_URL } from "./api"
import { useAuth } from "./auth"

const SocketContext = createContext<Socket | null>(null)

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const { token } = useAuth()
  const socket = useMemo(() => (token ? io(BASE_URL, { auth: { token }, transports: ["websocket"], autoConnect: false }) : null), [token])

  useEffect(() => {
    if (!socket) return
    socket.connect()
    return () => {
      socket.disconnect()
    }
  }, [socket])

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
}

export const useSocket = () => useContext(SocketContext)

export const useBoardRoom = (boardId: string | undefined, handlers: Record<string, (...args: never[]) => void>) => {
  const socket = useSocket()
  useEffect(() => {
    if (!socket || !boardId) return
    const join = () => socket.emit("board:join", boardId)
    join()
    socket.on("connect", join)
    for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler as (...args: unknown[]) => void)
    return () => {
      socket.off("connect", join)
      for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler as (...args: unknown[]) => void)
      socket.emit("board:leave", boardId)
    }
  }, [socket, boardId, handlers])
}
