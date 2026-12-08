import { createContext, useContext } from "react"
import type { Board } from "../../types/Board"

export interface BoardWork {
  board: Board
  userId?: string
  onTake: (taskId: string) => Promise<void>
}

export const BoardWorkContext = createContext<BoardWork | null>(null)

export const useBoardWork = () => useContext(BoardWorkContext)
