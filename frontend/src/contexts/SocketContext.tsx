import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import type { Socket } from "socket.io-client"
import { BASE_URL } from "../services/authAPI"
import { useAuth } from "./AuthContext"

export type ConnectionStatus = "idle" | "connecting" | "online" | "offline"

const SocketContext = createContext<{ socket: Socket | null; status: ConnectionStatus }>({ socket: null, status: "idle" })

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state } = useAuth()
  const [socket, setSocket] = useState<Socket | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>("idle")

  useEffect(() => {
    if (!state.token) return
    let active = true
    let instance: Socket | null = null
    setStatus("connecting")

    void import("socket.io-client").then(({ io }) => {
      if (!active) return
      instance = io(BASE_URL, { auth: { token: state.token }, transports: ["websocket"] })
      instance.on("connect", () => setStatus("online"))
      instance.on("disconnect", () => setStatus("offline"))
      instance.on("connect_error", (error) => {
        setStatus("offline")
        console.error("Socket connection error:", error.message)
      })
      setSocket(instance)
    })

    return () => {
      active = false
      instance?.disconnect()
      setSocket(null)
      setStatus("idle")
    }
  }, [state.token])

  return <SocketContext.Provider value={{ socket, status }}>{children}</SocketContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSocket = () => useContext(SocketContext).socket

// eslint-disable-next-line react-refresh/only-export-components
export const useConnectionStatus = () => useContext(SocketContext).status
