import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button, Field, Input, Modal } from "../ui"

interface ShareBoardModalProps {
  open: boolean
  boardId: string
  boardName: string
  onClose: () => void
}

export const ShareBoardModal = ({ open, boardId, boardName, onClose }: ShareBoardModalProps) => {
  const [copied, setCopied] = useState(false)

  const copy = () => {
    void navigator.clipboard.writeText(boardId)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal open={open} onClose={onClose} title={`Invitar a "${boardName}"`} size="sm" footer={<Button onClick={onClose}>Listo</Button>}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-muted">
          Comparte este código junto con la clave que definiste al crear el tablero. La otra persona debe usar{" "}
          <span className="font-medium text-ink">Unirme con código</span> desde su lista de tableros.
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
      </div>
    </Modal>
  )
}
