import { useState } from "react"
import { UserMinus } from "lucide-react"
import type { BoardMember } from "../../types/Board"
import { Avatar, Badge, Button, ConfirmDialog, IconButton, Modal, Select } from "../ui"

interface BoardTeamModalProps {
  open: boolean
  onClose: () => void
  members: BoardMember[]
  ownerId?: string
  currentUserId?: string
  canEdit: boolean
  onToggleSupervisor: (memberId: string, allow: boolean) => void
  onToggleManager: (memberId: string, allow: boolean) => void
  onToggleObserver: (memberId: string, observer: boolean) => void
  onRemove: (memberId: string) => Promise<void>
  onLeave: () => Promise<void>
}

const Toggle = ({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (value: boolean) => void; label: string }) => (
  <label className="inline-flex items-center gap-2 text-xs text-muted has-[:disabled]:opacity-50">
    <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
)

export const BoardTeamModal = ({
  open,
  onClose,
  members,
  ownerId,
  currentUserId,
  canEdit,
  onToggleSupervisor,
  onToggleManager,
  onToggleObserver,
  onRemove,
  onLeave,
}: BoardTeamModalProps) => {
  const [removing, setRemoving] = useState<BoardMember | null>(null)
  const [leaving, setLeaving] = useState(false)
  const isOwner = currentUserId === ownerId

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Equipo del tablero"
        description="Quién hace qué en este tablero."
        size="lg"
        footer={
          !isOwner && (
            <Button variant="secondary" className="mr-auto text-danger" onClick={() => setLeaving(true)}>
              Salir del tablero
            </Button>
          )
        }
      >
        <dl className="mb-4 grid gap-x-6 gap-y-2 rounded-md bg-sunken px-3 py-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="font-medium">Equipo</dt>
            <dd className="text-muted">Todos los que participan: crean tareas, las toman, trabajan en ellas y suben evidencia.</dd>
          </div>
          <div>
            <dt className="font-medium">Responsable</dt>
            <dd className="text-muted">Se elige en cada tarea. Es la persona que responde por entregarla; los demás asignados colaboran.</dd>
          </div>
          <div>
            <dt className="font-medium">Supervisor</dt>
            <dd className="text-muted">Revisa lo entregado: aprueba o devuelve con un motivo. También recibe los avisos de tareas bloqueadas.</dd>
          </div>
          <div>
            <dt className="font-medium">Solo mira</dt>
            <dd className="text-muted">Ve el tablero y comenta, pero no cambia tareas ni puede ser responsable.</dd>
          </div>
        </dl>
        <ul className="flex flex-col divide-y divide-line">
          {members.map((member) => {
            const memberIsOwner = member.id === ownerId
            return (
              <li key={member.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <Avatar name={member.name} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{member.name}</span>
                    {member.id === currentUserId && <span className="text-2xs font-normal text-muted">(tú)</span>}
                    {memberIsOwner && <Badge tone="outline">Dueño</Badge>}
                    {member.isObserver && <Badge tone="neutral">Solo mira</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted">{member.occupation || member.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {canEdit && !memberIsOwner && (
                    <Select
                      aria-label={`Participación de ${member.name}`}
                      className="h-8 w-auto text-xs"
                      value={member.isObserver ? "observer" : "member"}
                      onChange={(event) => onToggleObserver(member.id, event.target.value === "observer")}
                    >
                      <option value="member">Participa</option>
                      <option value="observer">Solo mira</option>
                    </Select>
                  )}
                  <Toggle
                    label="Supervisor"
                    checked={member.isSupervisor || memberIsOwner}
                    disabled={!canEdit || memberIsOwner || member.isObserver}
                    onChange={(value) => onToggleSupervisor(member.id, value)}
                  />
                  <Toggle
                    label="Gestiona columnas"
                    checked={member.canManageColumns || memberIsOwner}
                    disabled={!canEdit || memberIsOwner || member.isObserver}
                    onChange={(value) => onToggleManager(member.id, value)}
                  />
                  {canEdit && !memberIsOwner ? (
                    <IconButton label={`Quitar a ${member.name} del tablero`} size="sm" onClick={() => setRemoving(member)}>
                      <UserMinus />
                    </IconButton>
                  ) : (
                    canEdit && <span className="w-7" />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </Modal>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => (removing ? onRemove(removing.id) : undefined)}
        title={`¿Quitar a ${removing?.name ?? ""} del tablero?`}
        confirmLabel="Quitar del tablero"
        danger
      >
        Dejará de ver el tablero. Las tareas que llevaba pasan a otro asignado si lo hay; las que queden sin responsable te las mostraremos para que las reasignes. Su tiempo registrado se conserva.
      </ConfirmDialog>

      <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} onConfirm={onLeave} title="¿Salir del tablero?" confirmLabel="Salir del tablero" danger>
        Dejarás de verlo y de ser responsable de sus tareas; el dueño recibirá un aviso con las que queden sin responsable. Tu tiempo registrado se conserva.
      </ConfirmDialog>
    </>
  )
}
