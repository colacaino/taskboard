import { useState } from "react"
import toast from "react-hot-toast"
import { Download, FileCheck2, Fingerprint, MapPin } from "lucide-react"
import { reportAPI, reportErrorMessage, type ReportScope } from "../../services/reportAPI"
import { Button, Field, FormError, Input, Modal, OptionGroup } from "../ui"

export const BoardReportModal = ({ open, onClose, boardId }: { open: boolean; onClose: () => void; boardId: string }) => {
  const [scope, setScope] = useState<ReportScope>("evidence")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (from && to && from > to) {
      setError("La fecha de inicio es posterior a la de término.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      await reportAPI.board(boardId, { scope, from, to })
      toast.success("Informe descargado")
      onClose()
    } catch (err: unknown) {
      setError(await reportErrorMessage(err, "No se pudo generar el informe. Inténtalo de nuevo."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Informe de evidencias"
      description="Un PDF para tu cliente o auditor: cada tarea con sus fotos, cuándo y dónde se tomaron, quién la aprobó y su historial."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button icon={<Download />} onClick={submit} loading={loading}>
            Descargar PDF
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <OptionGroup<ReportScope>
          name="alcance-informe"
          legend="Qué tareas incluir"
          value={scope}
          onChange={setScope}
          options={[
            { value: "evidence", title: "Con evidencia", description: "Las que tienen fotos o archivos" },
            { value: "approved", title: "Aprobadas", description: "Lo que ya tiene visto bueno" },
            { value: "all", title: "Todas", description: "El tablero completo" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Desde" hint="Opcional">
            {(props) => <Input {...props} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />}
          </Field>
          <Field label="Hasta" hint="Opcional">
            {(props) => <Input {...props} type="date" value={to} onChange={(event) => setTo(event.target.value)} />}
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted">
          {scope === "all" ? "Con fechas, entran las tareas que cambiaron en ese período." : "Con fechas, entran solo las evidencias tomadas o subidas en ese período."}
        </p>
        <ul className="flex flex-col gap-2 rounded-md bg-sunken px-4 py-3 text-xs text-muted">
          <li className="flex gap-2">
            <FileCheck2 className="size-4 shrink-0 text-brand-ink" /> Fotos, archivos, sello de revisión y quién aprobó o rechazó, con fecha.
          </li>
          <li className="flex gap-2">
            <MapPin className="size-4 shrink-0 text-brand-ink" /> Fecha, hora y ubicación de las fotos tomadas con la app, con enlace al mapa.
          </li>
          <li className="flex gap-2">
            <Fingerprint className="size-4 shrink-0 text-brand-ink" /> La huella SHA-256 de cada archivo, para comprobar que nadie lo cambió.
          </li>
        </ul>
        {error && <FormError>{error}</FormError>}
      </div>
    </Modal>
  )
}
