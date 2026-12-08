import api from "./authAPI"
import type {
  Board,
  BoardActivity,
  BoardCandidate,
  BoardFile,
  BoardMember,
  CreateBoardData,
  JoinBoardData,
  WhiteboardState,
} from "../types/Board"

export const boardAPI = {
  getUserBoards: async (): Promise<Board[]> => {
    const response = await api.get("/boards")
    return response.data
  },

  create: async (boardData: CreateBoardData): Promise<Board> => {
    const response = await api.post("/boards", boardData)
    return response.data
  },

  getById: async (id: string): Promise<Board> => {
    const response = await api.get(`/boards/${id}`)
    return response.data
  },

  join: async (joinData: JoinBoardData): Promise<{ message: string; board: Board }> => {
    const response = await api.post("/boards/join", joinData)
    return response.data
  },

  update: async (id: string, boardData: Partial<CreateBoardData>): Promise<Board> => {
    const response = await api.put(`/boards/${id}`, boardData)
    return response.data
  },

  delete: async (id: string): Promise<{ message: string; boardId: string }> => {
    const response = await api.delete(`/boards/${id}`)
    return response.data
  },

  addColumn: async (boardId: string, data: { name: string; color?: string; isDoneColumn?: boolean }) => {
    const response = await api.post(`/boards/${boardId}/columns`, data)
    return response.data
  },

  updateColumn: async (
    boardId: string,
    columnKey: string,
    data: { name?: string; color?: string; isDoneColumn?: boolean; order?: number },
  ) => {
    const response = await api.put(`/boards/${boardId}/columns/${columnKey}`, data)
    return response.data
  },

  reorderColumns: async (boardId: string, orderedKeys: string[]) => {
    const response = await api.post(`/boards/${boardId}/columns/reorder`, { orderedKeys })
    return response.data
  },

  getWhiteboard: async (boardId: string): Promise<WhiteboardState> => {
    const response = await api.get(`/boards/${boardId}/whiteboard`)
    return response.data
  },

  clearWhiteboard: async (boardId: string): Promise<void> => {
    await api.delete(`/boards/${boardId}/whiteboard`)
  },

  uploadWhiteboardImage: async (boardId: string, file: File): Promise<{ url: string; size: number }> => {
    const form = new FormData()
    form.append("image", file, file.name || "imagen.png")
    const response = await api.post(`/boards/${boardId}/whiteboard/images`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return response.data
  },

  getChat: async (boardId: string) => {
    const response = await api.get(`/boards/${boardId}/chat`)
    return response.data
  },

  postChat: async (boardId: string, message: string) => {
    const response = await api.post(`/boards/${boardId}/chat`, { message })
    return response.data
  },

  listFiles: async (boardId: string): Promise<BoardFile[]> => {
    const response = await api.get(`/boards/${boardId}/files`)
    return response.data
  },

  uploadFile: async (boardId: string, file: File, description?: string): Promise<BoardFile> => {
    const form = new FormData()
    form.append("file", file)
    if (description) {
      form.append("description", description)
    }
    const response = await api.post(`/boards/${boardId}/files`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return response.data
  },

  deleteColumn: async (boardId: string, columnKey: string) => {
    const response = await api.delete(`/boards/${boardId}/columns/${columnKey}`)
    return response.data
  },

  updateColumnManagers: async (boardId: string, memberId: string, allow: boolean) => {
    const response = await api.post(`/boards/${boardId}/columns/managers`, { memberId, allow })
    return response.data
  },

  updateObserver: async (boardId: string, memberId: string, observer: boolean): Promise<{ orphanedTasks?: number }> => {
    const response = await api.post(`/boards/${boardId}/observers`, { memberId, observer })
    return response.data
  },

  updateSupervisors: async (boardId: string, memberId: string, allow: boolean) => {
    const response = await api.post(`/boards/${boardId}/supervisors`, { memberId, allow })
    return response.data
  },

  getMembers: async (boardId: string): Promise<BoardMember[]> => {
    const response = await api.get(`/boards/${boardId}/members`)
    return response.data
  },

  getCandidates: async (boardId: string): Promise<BoardCandidate[]> => {
    const response = await api.get(`/boards/${boardId}/candidates`)
    return response.data
  },

  addMembers: async (boardId: string, userIds: string[]): Promise<{ added: string[] }> => {
    const response = await api.post(`/boards/${boardId}/members`, { userIds })
    return response.data
  },

  removeMember: async (boardId: string, memberId: string): Promise<{ message: string; orphanedTasks?: number }> => {
    const response = await api.delete(`/boards/${boardId}/members/${memberId}`)
    return response.data
  },

  leave: async (boardId: string): Promise<{ message: string }> => {
    const response = await api.post(`/boards/${boardId}/leave`)
    return response.data
  },

  getActivity: async (boardId: string, limit = 100): Promise<BoardActivity[]> => {
    const response = await api.get(`/boards/${boardId}/activity`, { params: { limit } })
    return response.data.data || response.data
  },
}

export default api
