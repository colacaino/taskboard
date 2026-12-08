import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Check, Copy, UserPlus } from "lucide-react"
import toast from "react-hot-toast"
import { boardAPI } from "../../services/boardAPI"
import type { BoardCandidate } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { Avatar, Button, Field, Input, Modal, Spinner, cn } from "../ui"

interface ShareBoardModalProps {
  open: boolean
  boardId: string
  boardName: string
  canAdd?: boolean
  onAdded?: () => void
  onClose: () => void
}

export const ShareBoardModal = ({ open, boardId, boardName, canAdd = false, onAdded, onClose }: ShareBoardModalProps) => {
  const [copied, setCopied] = useState(false)
  const [candidates, setCandidates] = useState<BoardCandidate[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    if (!open || !canAdd) return
    setSelected([])
    setCandidates(null)
    boardAPI
      .getCandidates(boardId)
      .then(setCandidates)
      .catch(() => setCandidates([]))
  }, [open, canAdd, boardId])

  const copy = () => {
    void navigator.clipboard.writeText(boardId)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const toggle = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))

  const add = async () => {
    setAdding(true)
    try {
      const result = await boardAPI.addMembers(boardId, selected)
      toast.success(result.added.length === 1 ? "Persona agregada al tablero" : `${result.added.length} personas agregadas al tablero`)
      setCandidates((prev) => (prev ?? []).filter((person) => !result.added.includes(person.id)))
      setSelected([])
      onAdded?.()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo agregar a las personas"))
    } finally {
      setAdding(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Sumar personas a "${boardName}"`} size="sm" footer={<Button onClick={onClose}>Listo</Button>}>
      <div className="flex flex-col gap-5 text-sm">
        {canAdd && (
          <section aria-label="Personas de tu empresa">
            <h3 className="text-xs font-medium">De tu empresa</h3>
            <p className="mt-0.5 text-xs text-muted">Entran de inmediato, sin código ni clave, y reciben un aviso.</p>
            {candidates === null ? (
              <div className="flex justify-center py-4 text-muted">
                <Spinner label="Cargando personas" />
              </div>
            ) : candidates.length === 0 ? (
              <p className="mt-2 rounded-md bg-sunken px-3 py-2 text-xs text-muted">
                Todas las personas de tu empresa ya están en este tablero.{" "}
                <Link to="/workspace/settings" className="font-medium text-brand-ink hover:underline">
                  Invitar a alguien nuevo
                </Link>
              </p>
            ) : (
              <>
                <ul className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
                  {candidates.map((person) => {
                    const checked = selected.includes(person.id)
                    return (
                      <li key={person.id}>
                        <label className={cn("flex cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-1.5", checked ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50")}>
                          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={checked} onChange={() => toggle(person.id)} />
                          <Avatar name={person.name} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{person.name}</span>
                            <span className="block truncate text-2xs text-muted">{person.email}</span>
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
                <Button className="mt-2" size="sm" icon={<UserPlus />} disabled={selected.length === 0} loading={adding} onClick={add}>
                  {selected.length > 1 ? `Agregar ${selected.length} personas` : "Agregar al tablero"}
                </Button>
              </>
            )}
          </section>
        )}

        <section aria-label="Unirse con código">
          <h3 className="text-xs font-medium">{canAdd ? "De fuera de tu empresa" : "Con código y clave"}</h3>
          <p className="mt-0.5 mb-2 text-xs text-muted">
            Comparte este código junto con la clave del tablero. La otra persona debe usar <span className="font-medium text-ink">Unirme con código</span> desde su lista de tableros. Si no
            recuerdas la clave, define una nueva en la configuración del tablero.
          </p>
          <Field label="Código del tablero">
            {(props) => (
              <div className="flex gap-2">
                <Input {...props} readOnly value={boardId} onFocus={(e) => e.target.select()} spellCheck={false} />
                <Button variant="secondary" icon={copied ? <Check /> : <Copy />} onClick={copy}>
                  {copied ? "Copiado" : "Copiar"}
                </Button>
              </div>
            )}
          </Field>
        </section>
      </div>
    </Modal>
  )
}
