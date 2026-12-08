import { useMemo, useState } from "react"
import { Pressable, RefreshControl, SectionList, View } from "react-native"
import { router } from "expo-router"
import { ListChecks } from "lucide-react-native"
import { ScreenHeader } from "@/components/ScreenHeader"
import { TaskCard } from "@/components/TaskCard"
import { EmptyState, ErrorNotice, Loading, Text } from "@/components/ui"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"
import type { Board, Task } from "@/lib/types"
import { refId } from "@/lib/types"
import { sessionOf } from "@/lib/taskState"
import { useLoader } from "@/lib/useLoader"

type Filter = "open" | "review" | "done"

const startOfDay = (offset = 0) => {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() + offset)
  return day.getTime()
}

export default function MyTasksScreen() {
  const theme = useTheme()
  const { user } = useAuth()
  const [filter, setFilter] = useState<Filter>("open")
  const loader = useLoader(
    "mis-tareas",
    async () => {
      const [{ tasks, names }, boards] = await Promise.all([api.myTasks(), api.boards()])
      return { tasks, names, boards }
    },
    "No se pudieron cargar tus tareas.",
  )

  const sections = useMemo(() => {
    if (!loader.data) return []
    const boards = new Map<string, Board>(loader.data.boards.map((board) => [board._id, board]))
    const isDone = (task: Task) => Boolean(boards.get(task.board)?.columns.find((column) => column.key === task.status)?.isDoneColumn)
    const me = user?.id
    const mine = (task: Task) => Boolean(me && (task.assignees.includes(me) || task.createdBy === me))
    const iReview = (task: Task) => {
      const board = boards.get(task.board)
      return Boolean(me && board && (refId(board.owner) === me || board.supervisors.some((entry) => refId(entry) === me)))
    }
    const list = loader.data.tasks.filter((task) =>
      filter === "done" ? isDone(task) && mine(task) : filter === "review" ? task.reviewStatus === "pending" && !isDone(task) && (iReview(task) || mine(task)) : !isDone(task) && mine(task),
    )
    if (filter === "review") {
      const waiting = (task: Task) => task.reviewRequestedAt ?? task.updatedAt
      const toDecide = list.filter(iReview).sort((a, b) => waiting(a).localeCompare(waiting(b)))
      const sent = list.filter((task) => !iReview(task))
      return [
        { key: "decidir", title: "Esperan tu decisión", data: toDecide },
        { key: "enviadas", title: "Enviadas por ti, esperando respuesta", data: sent },
      ].filter((group) => group.data.length)
    }
    if (filter !== "open") return [{ key: filter, title: "", data: list }]
    const today = startOfDay()
    const groups: { key: string; title: string; data: Task[] }[] = [
      { key: "ahora", title: "En marcha o devueltas", data: [] },
      { key: "atrasadas", title: "Atrasadas", data: [] },
      { key: "hoy", title: "Para hoy", data: [] },
      { key: "semana", title: "Esta semana", data: [] },
      { key: "despues", title: "Más adelante o sin fecha", data: [] },
    ]
    for (const task of list) {
      const due = task.dueDate ? new Date(task.dueDate).getTime() : null
      if (sessionOf(task, me) || task.reviewStatus === "rejected") groups[0].data.push(task)
      else if (due !== null && due < today) groups[1].data.push(task)
      else if (due !== null && due < startOfDay(1)) groups[2].data.push(task)
      else if (due !== null && due < startOfDay(7)) groups[3].data.push(task)
      else groups[4].data.push(task)
    }
    return groups.filter((group) => group.data.length)
  }, [loader.data, filter, user?.id])

  const boardName = (task: Task) => loader.data?.boards.find((board) => board._id === task.board)?.name
  const names = { ...(loader.data?.names ?? {}), ...(user ? { [user.id]: user.name } : {}) }

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Mis tareas">
        <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="tablist">
          {(
            [
              ["open", "Pendientes"],
              ["review", "Revisión"],
              ["done", "Terminadas"],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === value }}
              onPress={() => setFilter(value)}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: filter === value ? theme.brand : theme.surface, borderWidth: 1, borderColor: filter === value ? theme.brand : theme.line }}
            >
              <Text variant="caption" color={filter === value ? theme.onBrand : theme.ink} style={{ fontSize: 13 }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScreenHeader>
      {loader.loading ? (
        <Loading label="Cargando tus tareas" />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(task) => task._id}
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 10 }}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={loader.refreshing} onRefresh={loader.refresh} tintColor={theme.brand} />}
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text variant="caption" color={section.title === "Atrasadas" ? theme.danger : theme.muted} style={{ marginTop: 10, fontSize: 12.5 }}>
                {section.title}
              </Text>
            ) : null
          }
          renderItem={({ item }) => (
            <TaskCard task={item} names={names} boardName={boardName(item)} done={filter === "done"} onPress={() => router.push({ pathname: "/task/[id]", params: { id: item._id, board: item.board } })} />
          )}
          ListHeaderComponent={loader.error ? <ErrorNotice message={loader.error} onRetry={loader.refresh} /> : undefined}
          ListEmptyComponent={
            loader.error ? undefined : (
              <EmptyState
                icon={<ListChecks color={theme.brand} size={26} />}
                title={filter === "open" ? "Nada pendiente" : filter === "review" ? "Nada esperando revisión" : "Aún no terminas tareas"}
                body={
                  filter === "open"
                    ? "Cuando te asignen una tarea en cualquier tablero, aparecerá aquí."
                    : filter === "review"
                      ? "Aquí verás las tareas que esperan tu aprobación y las que enviaste a revisar."
                      : undefined
                }
              />
            )
          }
        />
      )}
    </View>
  )
}
