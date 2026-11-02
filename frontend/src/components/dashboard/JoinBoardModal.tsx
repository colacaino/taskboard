import type React from "react"
import { useEffect, useState } from "react"
import { boardAPI } from "../../services/boardAPI"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, Field, FormError, Input, Modal } from "../ui"

interface JoinBoardModalProps {
  open: boolean
  onClose: () => void
  onBoardJoined: (board: Board) => void
}

export const JoinBoardModal: React.FC<JoinBoardModalProps> = ({ open, onClose, onBoardJoined }) => {
  const [boardId, setBoardId] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setBoardId("")
      setPassword("")
      setError(null)
    }
  }, [open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!boardId.trim()) return setError("Pega el código del tablero")
    if (password.trim().length < 6) return setError("La clave tiene al menos 6 caracteres")

    setLoading(true)
    setError(null)
    try {
      const response = await boardAPI.join({ boardId: boardId.trim(), password: password.trim() })
      onBoardJoined(response.board)
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudo unir al tablero"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Unirme a un tablero"
      description="Pide al dueño del tablero su código y la clave de acceso."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" form="join-board-form" loading={loading}>
            Unirme
          </Button>
        </>
      }
    >
      <form id="join-board-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label="Código del tablero">
          {(props) => (
            <Input {...props} autoFocus value={boardId} onChange={(e) => setBoardId(e.target.value)} spellCheck={false} autoComplete="off" />
          )}
        </Field>
        <Field label="Clave">
          {(props) => <Input {...props} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  )
}
