import type React from "react"
import { useEffect, useState } from "react"
import toast from "react-hot-toast"
import { boardAPI } from "../../services/boardAPI"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, Field, FormError, Input, Modal, Textarea } from "../ui"

interface BoardSettingsModalProps {
  open: boolean
  onClose: () => void
  board: Board
  onSaved: (board: Board) => void
}

export const BoardSettingsModal = ({ open, onClose, board, onSaved }: BoardSettingsModalProps) => {
  const [name, setName] = useState(board.name)
  const [description, setDescription] = useState(board.description ?? "")
  const [password, setPassword] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName(board.name)
      setDescription(board.description ?? "")
      setPassword("")
      setError(null)
    }
  }, [open, board.name, board.description])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return setError("El tablero necesita un nombre")
    if (password && password.trim().length < 6) return setError("La clave nueva debe tener al menos 6 caracteres")
    setSaving(true)
    setError(null)
    try {
      const updated = await boardAPI.update(board._id, {
        name: name.trim(),
        description: description.trim(),
        ...(password.trim() ? { password: password.trim() } : {}),
      })
      onSaved(updated)
      toast.success(password ? "Tablero actualizado. Comparte la clave nueva con tu equipo." : "Tablero actualizado")
      onClose()
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo guardar el tablero"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración del tablero"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="board-settings-form" loading={saving}>
            Guardar cambios
          </Button>
        </>
      }
    >
      <form id="board-settings-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError>{error}</FormError>
        <Field label="Nombre">{(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
        <Field label="Descripción" hint="Opcional">
          {(props) => <Textarea {...props} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        {!board.isPersonal && (
          <Field label="Clave nueva para unirse" hint="Déjala vacía para mantener la actual. Quienes ya están en el tablero no se ven afectados.">
            {(props) => <Input {...props} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />}
          </Field>
        )}
      </form>
    </Modal>
  )
}
