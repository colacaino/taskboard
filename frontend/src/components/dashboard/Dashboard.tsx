import type React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import toast from "react-hot-toast"
import { Plus } from "lucide-react"
import { useAuth } from "../../contexts/AuthContext"
import { boardAPI } from "../../services/boardAPI"
import { BoardList } from "./BoardList"
import { CreateBoardModal } from "./CreateBoardModal"
import { JoinBoardModal } from "./JoinBoardModal"
import { WelcomeOnboarding } from "./WelcomeOnboarding"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { PageContainer, PageHeader } from "../layout/AppShell"
import { Button, FormError, Tabs } from "../ui"

type Filter = "all" | "team" | "supervised" | "personal"

const isSupervised = (board: Board) => board.boardType === "supervised" || board.boardType === "classroom"

const matchesFilter = (board: Board, filter: Filter) => {
  if (filter === "all") return true
  if (filter === "supervised") return isSupervised(board)
  return board.boardType === filter
}

export const Dashboard: React.FC = () => {
  useDocumentTitle("Tableros")
  const { state: authState } = useAuth()
  const [boards, setBoards] = useState<Board[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)

  const onboardingKey = authState.user?.id ? `tb_onboarding_${authState.user.id}` : null

  useEffect(() => {
    if (onboardingKey && !localStorage.getItem(onboardingKey)) setShowOnboarding(true)
  }, [onboardingKey])

  const handleCloseOnboarding = () => {
    if (onboardingKey) localStorage.setItem(onboardingKey, "true")
    setShowOnboarding(false)
  }

  const fetchBoards = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setBoards(await boardAPI.getUserBoards())
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudieron cargar los tableros"))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchBoards()
  }, [fetchBoards])

  const counts = useMemo(
    () => ({
      all: boards.length,
      team: boards.filter((board) => board.boardType === "team").length,
      supervised: boards.filter(isSupervised).length,
      personal: boards.filter((board) => board.boardType === "personal").length,
    }),
    [boards],
  )

  const visibleBoards = boards.filter((board) => matchesFilter(board, filter))

  const handleBoardCreated = (newBoard: Board) => {
    setBoards((prev) => [newBoard, ...prev])
    setShowCreateModal(false)
    toast.success(`Tablero "${newBoard.name}" creado`)
  }

  const handleBoardJoined = (joinedBoard: Board) => {
    setBoards((prev) => [joinedBoard, ...prev])
    setShowJoinModal(false)
    toast.success(`Te uniste a "${joinedBoard.name}"`)
  }

  const handleBoardDeleted = (boardId: string) => {
    setBoards((prev) => prev.filter((board) => board._id !== boardId))
    toast.success("Tablero eliminado")
  }

  return (
    <PageContainer>
      <PageHeader
        title="Tableros"
        description={`Hola, ${authState.user?.name?.split(" ")[0] || ""}. Estos son los tableros en los que participas.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowJoinModal(true)}>
              Unirme con código
            </Button>
            <Button icon={<Plus />} onClick={() => setShowCreateModal(true)}>
              Nuevo tablero
            </Button>
          </>
        }
      />

      <Tabs
        className="mt-7"
        label="Filtrar tableros"
        value={filter}
        onChange={setFilter}
        items={[
          { value: "all", label: "Todos", count: counts.all },
          { value: "team", label: "Equipo", count: counts.team },
          { value: "supervised", label: "Supervisados", count: counts.supervised },
          { value: "personal", label: "Personales", count: counts.personal },
        ]}
      />

      <div className="mt-4">
        {error ? (
          <div className="flex flex-col items-start gap-3">
            <FormError>{error}</FormError>
            <Button variant="secondary" size="sm" onClick={fetchBoards}>
              Reintentar
            </Button>
          </div>
        ) : (
          <BoardList
            boards={visibleBoards}
            loading={loading}
            filtered={filter !== "all"}
            currentUserId={authState.user?.id}
            onBoardDeleted={handleBoardDeleted}
            onCreate={() => setShowCreateModal(true)}
          />
        )}
      </div>

      <CreateBoardModal open={showCreateModal} onClose={() => setShowCreateModal(false)} onBoardCreated={handleBoardCreated} />
      <JoinBoardModal open={showJoinModal} onClose={() => setShowJoinModal(false)} onBoardJoined={handleBoardJoined} />
      {showOnboarding && (
        <WelcomeOnboarding
          userName={authState.user?.name?.split(" ")[0] || ""}
          onClose={handleCloseOnboarding}
          onCreateBoard={() => {
            handleCloseOnboarding()
            setShowCreateModal(true)
          }}
        />
      )}
    </PageContainer>
  )
}
