import type React from "react"
import { useState } from "react"
import { Link } from "react-router-dom"
import toast from "react-hot-toast"
import { Copy, Eye, Lock, MoreHorizontal, Plus, Trash2, Users } from "lucide-react"
import { boardAPI } from "../../services/boardAPI"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Menu, MenuItem, MenuSeparator, Skeleton } from "../ui"

interface BoardListProps {
  boards: Board[]
  loading: boolean
  filtered: boolean
  currentUserId?: string
  onBoardDeleted: (boardId: string) => void
  onCreate: () => void
}

const TYPE_META = {
  personal: { label: "Personal", icon: Lock },
  team: { label: "Equipo", icon: Users },
  supervised: { label: "Supervisado", icon: Eye },
  classroom: { label: "Supervisado", icon: Eye },
} as const

const relativeDate = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days < 1) return "hoy"
  if (days === 1) return "ayer"
  if (days < 30) return `hace ${days} días`
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" })
}

export const BoardList: React.FC<BoardListProps> = ({ boards, loading, filtered, currentUserId, onBoardDeleted, onCreate }) => {
  const [pendingDelete, setPendingDelete] = useState<Board | null>(null)

  const deleteBoard = async (board: Board) => {
    try {
      await boardAPI.delete(board._id)
      onBoardDeleted(board._id)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar el tablero"))
      throw error
    }
  }

  const copyCode = (board: Board) => {
    void navigator.clipboard.writeText(board._id)
    toast.success("Código copiado. Compártelo junto con la clave del tablero.")
  }

  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-[9.5rem] rounded-lg" />
        ))}
      </div>
    )
  }

  if (!boards.length) {
    return filtered ? (
      <EmptyState title="No hay tableros de este tipo">Cambia de filtro o crea uno nuevo.</EmptyState>
    ) : (
      <EmptyState
        title="Crea tu primer tablero"
        action={
          <Button icon={<Plus />} onClick={onCreate}>
            Nuevo tablero
          </Button>
        }
      >
        Un tablero personal para ti, uno de equipo para colaborar o uno supervisado si alguien debe aprobar el trabajo.
      </EmptyState>
    )
  }

  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {boards.map((board) => {
          const meta = TYPE_META[board.boardType] ?? TYPE_META.team
          const isOwner = board.owner === currentUserId
          const columns = [...(board.columns ?? [])].sort((a, b) => a.order - b.order)
          return (
            <li
              key={board._id}
              className="group relative flex min-h-[9.5rem] flex-col rounded-lg border border-line bg-surface p-4 pt-3.5 shadow-edge transition-[box-shadow,border-color,transform] hover:-translate-y-0.5 hover:border-transparent hover:shadow-lift"
            >
              {columns.length > 0 && (
                <div aria-hidden className="mb-3.5 flex h-1.5 gap-1" title={columns.map((column) => column.name).join(", ")}>
                  {columns.map((column) => (
                    <span
                      key={column.key}
                      className="col-swatch flex-1 rounded-full"
                      style={{ "--col": column.color || undefined } as React.CSSProperties}
                    />
                  ))}
                </div>
              )}
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/board/${board._id}`}
                    className="block truncate font-display text-base font-bold tracking-[-0.015em] after:absolute after:inset-0 after:rounded-lg group-hover:text-brand-ink focus-visible:after:outline-2 focus-visible:after:outline-brand focus-visible:outline-none"
                  >
                    {board.name}
                  </Link>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">{board.description || "Sin descripción"}</p>
                </div>
                <div className="relative z-10 -mt-1 -mr-1.5">
                  <Menu
                    trigger={
                      <IconButton label={`Opciones de ${board.name}`} size="sm">
                        <MoreHorizontal />
                      </IconButton>
                    }
                  >
                    {!board.isPersonal && (
                      <MenuItem icon={<Copy />} onSelect={() => copyCode(board)}>
                        Copiar código para unirse
                      </MenuItem>
                    )}
                    {isOwner && (
                      <>
                        {!board.isPersonal && <MenuSeparator />}
                        <MenuItem icon={<Trash2 />} danger onSelect={() => setPendingDelete(board)}>
                          Eliminar tablero
                        </MenuItem>
                      </>
                    )}
                    {board.isPersonal && !isOwner && <MenuItem>Sin acciones disponibles</MenuItem>}
                  </Menu>
                </div>
              </div>
              <div className="mt-auto flex items-center gap-3 pt-4 text-2xs text-muted">
                <Badge tone={meta.label === "Supervisado" ? "attention" : "brand"}>
                  <meta.icon aria-hidden />
                  {meta.label}
                </Badge>
                <span className="inline-flex items-center gap-1 tabular-nums" title="Miembros">
                  <Users aria-hidden className="size-3.5" />
                  {board.members.length}
                </span>
                <span className="ml-auto">Editado {relativeDate(board.updatedAt || board.createdAt)}</span>
              </div>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            onClick={onCreate}
            className="flex h-full min-h-[9.5rem] w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-line-strong text-sm font-medium text-muted transition-colors hover:border-brand/50 hover:bg-brand-soft/50 hover:text-brand-ink"
          >
            <span className="flex size-9 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
              <Plus className="size-4" />
            </span>
            Nuevo tablero
          </button>
        </li>
      </ul>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => (pendingDelete ? deleteBoard(pendingDelete) : undefined)}
        title={`¿Eliminar "${pendingDelete?.name ?? ""}"?`}
        confirmLabel="Eliminar tablero"
        danger
      >
        Se borrarán todas sus tareas, archivos, chat e historial. Esta acción no se puede deshacer.
      </ConfirmDialog>
    </>
  )
}
