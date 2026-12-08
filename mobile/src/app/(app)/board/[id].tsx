import { useMemo, useRef, useState } from "react"
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native"
import { router, useLocalSearchParams } from "expo-router"
import * as Haptics from "expo-haptics"
import { BarChart3, Camera, Eye, Plus, Sparkles } from "lucide-react-native"
import { AiSummarySheet } from "@/components/AiSummarySheet"
import { InsightsSheet } from "@/components/InsightsSheet"
import { MoveSheet } from "@/components/MoveSheet"
import { columnNeedsEvidence } from "@/lib/taskState"
import { ScreenHeader } from "@/components/ScreenHeader"
import { TaskCard } from "@/components/TaskCard"
import { Button, ErrorNotice, IconButton, Loading, Text, type TextInputRef } from "@/components/ui"
import { api, errorMessage } from "@/lib/api"
import { columnColor, fonts, radius, strongColumn, useTheme } from "@/lib/theme"
import type { BoardColumn, Task } from "@/lib/types"
import { useBoard } from "@/lib/useBoard"
import { useLoader } from "@/lib/useLoader"

const QuickAdd = ({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) => {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [saving, setSaving] = useState(false)
  const input = useRef<TextInputRef | null>(null)
  const submit = async () => {
    if (!title.trim()) return setOpen(false)
    setSaving(true)
    const ok = await onAdd(title.trim())
    setSaving(false)
    if (ok) {
      setTitle("")
      input.current?.focus()
    }
  }
  if (!open)
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, padding: 12, borderRadius: radius.md, opacity: pressed ? 0.6 : 1 })}
      >
        <Plus size={16} color={theme.brandInk} />
        <Text variant="label" color={theme.brandInk}>
          Agregar tarea
        </Text>
      </Pressable>
    )
  return (
    <View style={{ backgroundColor: theme.surface, borderRadius: radius.md, padding: 10, gap: 8, borderWidth: 1, borderColor: theme.brand }}>
      <TextInput
        ref={input}
        autoFocus
        value={title}
        onChangeText={setTitle}
        placeholder="¿Qué hay que hacer?"
        placeholderTextColor={theme.faint}
        accessibilityLabel="Título de la nueva tarea"
        onSubmitEditing={submit}
        blurOnSubmit={false}
        returnKeyType="done"
        style={{ fontFamily: fonts.body, fontSize: 16, color: theme.ink, minHeight: 40 }}
      />
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
        <Button title="Cancelar" kind="ghost" size="sm" onPress={() => setOpen(false)} />
        <Button title="Agregar" size="sm" loading={saving} onPress={submit} />
      </View>
    </View>
  )
}

export default function BoardScreen() {
  const theme = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { width } = useWindowDimensions()
  const pager = useRef<FlatList<BoardColumn> | null>(null)
  const [page, setPage] = useState(0)
  const [moving, setMoving] = useState<Task | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [insightsOpen, setInsightsOpen] = useState(false)
  const ai = useLoader("ia-activa", () => api.aiStatus(), "")
  const { board, tasks: allTasks, columns, names, readOnly, loading, error, refreshing, refresh, updateTasks, putTask } = useBoard(id)

  const blockedCounts = useMemo(() => {
    const done = new Set(columns.filter((column) => column.isDoneColumn).map((column) => column.key))
    const byId = new Map(allTasks.map((task) => [task._id, task]))
    return Object.fromEntries(allTasks.map((task) => [task._id, (task.dependsOn ?? []).filter((dep) => byId.get(dep) && !done.has(byId.get(dep)!.status)).length]))
  }, [allTasks, columns])

  if (loading) return <Loading label="Cargando tablero" />
  if (!board)
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Tablero" back />
        <ErrorNotice message={error ?? "No se pudo cargar el tablero."} onRetry={refresh} />
      </View>
    )

  const move = async (task: Task, column: BoardColumn) => {
    setMoving(null)
    const previous = allTasks
    updateTasks((tasks) => tasks.map((item) => (item._id === task._id ? { ...item, status: column.key } : item)))
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    try {
      putTask(await api.updateTask(task._id, { status: column.key }))
    } catch (err) {
      updateTasks(() => previous)
      Alert.alert("No se pudo mover la tarea", errorMessage(err, "Inténtalo de nuevo."))
    }
  }

  const add = async (column: BoardColumn, title: string) => {
    try {
      putTask(await api.createTask(id, title, column.key))
      return true
    } catch (err) {
      Alert.alert("No se pudo crear la tarea", errorMessage(err, "Inténtalo de nuevo."))
      return false
    }
  }

  const columnWidth = Math.min(width - 40, 420)
  const goTo = (index: number) => pager.current?.scrollToOffset({ offset: index * (columnWidth + 12), animated: true })

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        eyebrow={board.boardType === "supervised" ? "Tablero supervisado" : "Tablero"}
        title={board.name}
        back
        deep
        right={
          <View style={{ flexDirection: "row" }}>
            <IconButton label="Indicadores del tablero" onPress={() => setInsightsOpen(true)} tone="onDeep">
              <BarChart3 size={22} color={theme.onDeep} />
            </IconButton>
            {ai.data?.enabled && (
              <IconButton label="Resumen del tablero" onPress={() => setSummaryOpen(true)} tone="onDeep">
                <Sparkles size={22} color={theme.highlight} />
              </IconButton>
            )}
          </View>
        }
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {columns.map((column, index) => {
            const count = allTasks.filter((task) => task.status === column.key).length
            const active = index === page
            return (
              <Pressable
                key={column.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${column.name}, ${count} ${count === 1 ? "tarea" : "tareas"}`}
                onPress={() => goTo(index)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: active ? theme.highlight : "rgba(255,255,255,0.08)" }}
              >
                <Text variant="caption" color={active ? theme.onHighlight : theme.onDeep} style={{ fontSize: 12.5 }}>
                  {column.name}
                </Text>
                <Text variant="caption" color={active ? theme.onHighlight : theme.onDeepMuted}>
                  {count}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </ScreenHeader>

      {readOnly && (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: theme.brandSoft, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Eye size={16} color={theme.brandInk} />
          <Text variant="small" color={theme.brandInk} style={{ flex: 1 }}>
            En este tablero solo miras: puedes ver las tareas y comentar.
          </Text>
        </View>
      )}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FlatList
          ref={pager}
          horizontal
          data={columns}
          keyExtractor={(column) => column.key}
          showsHorizontalScrollIndicator={false}
          snapToInterval={columnWidth + 12}
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}
          onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / (columnWidth + 12)))}
          onScroll={(event) => {
            const next = Math.round(event.nativeEvent.contentOffset.x / (columnWidth + 12))
            if (next !== page) setPage(next)
          }}
          scrollEventThrottle={64}
          renderItem={({ item: column }) => {
            const tasks = allTasks.filter((task) => task.status === column.key).sort((a, b) => a.order - b.order)
            return (
              <View style={{ width: columnWidth, backgroundColor: columnColor(column.color) + "66", borderRadius: radius.lg, borderTopWidth: 3, borderTopColor: strongColumn(column.color) }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>
                  <Text variant="heading" style={{ fontSize: 16 }}>
                    {column.name}
                  </Text>
                  {columnNeedsEvidence(board, column) && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Camera size={13} color={theme.brandInk} />
                      <Text variant="caption" color={theme.brandInk}>
                        Pide evidencia
                      </Text>
                    </View>
                  )}
                </View>
                <FlatList
                  data={tasks}
                  keyExtractor={(task) => task._id}
                  contentContainerStyle={{ padding: 10, paddingTop: 4, gap: 8 }}
                  refreshing={refreshing}
                  onRefresh={refresh}
                  renderItem={({ item: task }) => (
                    <TaskCard
                      task={task}
                      names={names}
                      done={column.isDoneColumn}
                      blockedBy={blockedCounts[task._id]}
                      onPress={() => router.push({ pathname: "/task/[id]", params: { id: task._id, board: id } })}
                      onLongPress={
                        readOnly
                          ? undefined
                          : () => {
                              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
                              setMoving(task)
                            }
                      }
                    />
                  )}
                  ListEmptyComponent={
                    <Text variant="small" color={theme.muted} style={{ textAlign: "center", paddingVertical: 24 }}>
                      Sin tareas en esta columna
                    </Text>
                  }
                  ListFooterComponent={readOnly ? undefined : <QuickAdd onAdd={(title) => add(column, title)} />}
                />
              </View>
            )
          }}
        />
      </KeyboardAvoidingView>

      {ai.data?.enabled && (
        <AiSummarySheet
          boardId={id}
          open={summaryOpen}
          onClose={() => setSummaryOpen(false)}
          tasks={allTasks}
          onOpenTask={(task) => {
            setSummaryOpen(false)
            router.push({ pathname: "/task/[id]", params: { id: task._id, board: id } })
          }}
        />
      )}
      <InsightsSheet
        boardId={id}
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        onOpenTask={(taskId) => {
          setInsightsOpen(false)
          router.push({ pathname: "/task/[id]", params: { id: taskId, board: id } })
        }}
      />
      <MoveSheet task={moving} board={board} columns={columns} tasks={allTasks} onClose={() => setMoving(null)} onMove={move} />
    </View>
  )
}
