import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { Image } from "expo-image"
import * as Haptics from "expo-haptics"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ArrowRightLeft, CalendarDays, UserPlus, Camera, Check, FileDown, Images, Link2, MapPin, MessageSquare, Pause, Play, Send, Square, SquareCheck, X } from "lucide-react-native"
import { AssigneesSheet } from "@/components/AssigneesSheet"
import { ClientReview } from "@/components/ClientReview"
import { PendingEvidence } from "@/components/PendingEvidence"
import { EvidenceCheck } from "@/components/EvidenceCheck"
import { CaptureInfo, EvidenceGallery } from "@/components/EvidenceGallery"
import { MoveSheet } from "@/components/MoveSheet"
import { ScreenHeader } from "@/components/ScreenHeader"
import { formatDay } from "@/components/TaskCard"
import { Avatar, Button, Card, ErrorNotice, IconButton, Loading, ReviewStamp, Text } from "@/components/ui"
import { api, errorMessage } from "@/lib/api"
import { EvidenceError, evidenceForm, pickEvidence, type EvidencePhoto, type EvidenceSource } from "@/lib/evidence"
import { shareTaskReport } from "@/lib/report"
import { fonts, radius, strongColumn, useTheme } from "@/lib/theme"
import type { BoardColumn, Task } from "@/lib/types"
import { useBoard } from "@/lib/useBoard"
import { enqueueEvidence, flushQueue, isPending, onEvidenceUploaded, queueAvailable } from "@/lib/uploadQueue"

const minutes = (task: Task, now: number) => (task.timeSpent ?? 0) + (task.timerStartTime ? Math.floor((now - new Date(task.timerStartTime).getTime()) / 60_000) : 0)
const formatMinutes = (total: number) => (total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${total % 60 ? `${total % 60} min` : ""}`.trim())

const Section = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => (
  <View style={{ gap: 10 }}>
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Text variant="heading" style={{ fontSize: 16, flex: 1 }} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
    {children}
  </View>
)

const EvidencePreview = ({ photo, uploading, onCancel, onConfirm }: { photo: EvidencePhoto | null; uploading: boolean; onCancel: () => void; onConfirm: (note: string) => void }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [note, setNote] = useState("")
  return (
    <Modal visible={Boolean(photo)} animationType="slide" onRequestClose={onCancel}>
      {photo && (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.canvas }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, gap: 16 }} keyboardShouldPersistTaps="handled">
            <Text variant="title">Revisa la evidencia</Text>
            <Image source={{ uri: photo.uri }} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: theme.sunken }} contentFit="cover" />
            <Card style={{ gap: 6 }}>
              <CaptureInfo
                names={{ yo: "ti" }}
                file={{
                  _id: "preview",
                  name: photo.name,
                  url: photo.uri,
                  uploadedBy: "yo",
                  createdAt: photo.takenAt,
                  kind: "evidence",
                  capture: { source: photo.source, takenAt: photo.takenAt, ...photo.location, accuracy: photo.location?.accuracy ?? undefined },
                }}
              />
              {!photo.location && photo.source === "camera" && (
                <Text variant="caption" color={theme.muted}>
                  Si permites la ubicación, el supervisor sabrá que la foto es del lugar correcto.
                </Text>
              )}
            </Card>
            <View style={{ gap: 6 }}>
              <Text variant="label">Nota para el supervisor (opcional)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Ej.: losa del piso 5, lado norte"
                placeholderTextColor={theme.faint}
                multiline
                accessibilityLabel="Nota para el supervisor"
                style={{ minHeight: 70, borderRadius: radius.md, borderWidth: 1, borderColor: theme.lineStrong, backgroundColor: theme.surface, padding: 12, fontFamily: fonts.body, fontSize: 15, color: theme.ink, textAlignVertical: "top" }}
              />
            </View>
            <Button title="Subir evidencia" kind="highlight" size="lg" loading={uploading} icon={<Check size={18} color={theme.onHighlight} />} onPress={() => onConfirm(note)} />
            <Button title="Descartar" kind="ghost" disabled={uploading} onPress={onCancel} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Modal>
  )
}

const TaskDetail = ({ taskId, boardId }: { taskId: string; boardId: string }) => {
  const theme = useTheme()
  const { board, tasks, members, userId, columns, names, readOnly, canReview, loading, error, refresh, putTask } = useBoard(boardId)
  const [moving, setMoving] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [photo, setPhoto] = useState<EvidencePhoto | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [comment, setComment] = useState("")
  const [now, setNow] = useState(() => Date.now())

  const task = tasks.find((item) => item._id === taskId)

  useEffect(() => onEvidenceUploaded((updated) => updated._id === taskId && putTask(updated)), [taskId, putTask])

  useEffect(() => {
    if (!task?.timerStartTime) return
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [task?.timerStartTime])

  if (loading) return <Loading label="Cargando tarea" />
  if (!board || !task)
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Tarea" back />
        <ErrorNotice message={error ?? "Esta tarea ya no existe en el tablero."} onRetry={error ? refresh : undefined} />
      </View>
    )

  const column = columns.find((item) => item.key === task.status)
  const reviewColumn = column?.requiresEvidence || column?.isDoneColumn
  const canRequestReview = !readOnly && task.evidence.length > 0 && (task.reviewStatus === "none" || task.reviewStatus === "rejected" || !task.reviewStatus)

  const act = async (key: string, fn: () => Promise<Task>, success?: string) => {
    setBusy(key)
    try {
      putTask(await fn())
      if (success) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    } catch (err) {
      Alert.alert("No se pudo completar", errorMessage(err, "Inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
  }

  const capture = async (source: EvidenceSource) => {
    try {
      const picked = await pickEvidence(source)
      if (picked) setPhoto(picked)
    } catch (err) {
      Alert.alert(source === "camera" ? "No se pudo abrir la cámara" : "No se pudo abrir la galería", err instanceof EvidenceError ? err.message : "Inténtalo de nuevo.")
    }
  }

  const upload = async (note: string) => {
    if (!photo) return
    setUploading(true)
    if (queueAvailable && userId) {
      try {
        const item = enqueueEvidence({ userId, taskId: task._id, boardId, taskTitle: task.title, photo, note })
        setPhoto(null)
        await flushQueue(userId)
        if (isPending(item.id)) {
          Alert.alert("Foto guardada en el teléfono", "No hay conexión con TaskBoard. La foto quedó guardada con su hora y ubicación, y se subirá sola cuando vuelva la señal.")
        } else {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
        }
      } catch {
        Alert.alert("No se pudo guardar la foto", "Inténtalo de nuevo.")
      } finally {
        setUploading(false)
      }
      return
    }
    try {
      const { task: updated } = await api.uploadEvidence(task._id, await evidenceForm(photo, note))
      putTask(updated)
      setPhoto(null)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    } catch (err) {
      Alert.alert("No se pudo subir la evidencia", errorMessage(err, "Revisa tu conexión e inténtalo de nuevo."))
    } finally {
      setUploading(false)
    }
  }

  const move = async (_task: Task, target: BoardColumn) => {
    setMoving(false)
    await act("move", () => api.updateTask(task._id, { status: target.key }), "ok")
  }

  const toggleCheck = (index: number) => {
    const checklist = task.checklist.map((item, i) => (i === index ? { ...item, done: !item.done } : item))
    putTask({ ...task, checklist })
    void Haptics.selectionAsync().catch(() => undefined)
    api.updateTask(task._id, { checklist }).then(putTask, (err) => {
      putTask(task)
      Alert.alert("No se pudo guardar la checklist", errorMessage(err, "Inténtalo de nuevo."))
    })
  }

  const reject = () => {
    if (Platform.OS === "ios") {
      Alert.prompt("Rechazar tarea", "Explica qué falta o qué hay que corregir.", async (reason) => {
        if (reason?.trim()) await api.addComment(task._id, `Rechazada: ${reason.trim()}`).catch(() => undefined)
        await act("reject", () => api.reject(task._id))
      })
      return
    }
    if (!comment.trim()) {
      Alert.alert("Escribe el motivo", "Escribe en los comentarios qué falta o qué corregir, y luego pulsa Rechazar.")
      return
    }
    void (async () => {
      setBusy("reject")
      try {
        await api.addComment(task._id, `Rechazada: ${comment.trim()}`)
        setComment("")
        putTask(await api.reject(task._id))
      } catch (err) {
        Alert.alert("No se pudo rechazar", errorMessage(err, "Inténtalo de nuevo."))
      } finally {
        setBusy(null)
      }
    })()
  }

  const downloadReport = async () => {
    setBusy("report")
    try {
      await shareTaskReport(task._id, task.title)
    } catch (err) {
      Alert.alert("No se pudo compartir el informe", errorMessage(err, "Revisa tu conexión e inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
  }

  const sendComment = async () => {
    if (!comment.trim()) return
    await act("comment", () => api.addComment(task._id, comment.trim()))
    setComment("")
  }

  const spent = minutes(task, now)
  const comments = [...(task.comments ?? [])].reverse()
  const blockedBy = (task.dependsOn ?? []).map((id) => tasks.find((item) => item._id === id)).filter((item) => item && !columns.find((c) => c.key === item.status)?.isDoneColumn)

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        eyebrow={board.name}
        title={task.title}
        back
        right={
          busy === "report" ? (
            <View style={{ width: 40, alignItems: "center" }}>
              <ActivityIndicator color={theme.brand} />
            </View>
          ) : (
            <IconButton label="Compartir informe PDF de la tarea" onPress={() => void downloadReport()}>
              <FileDown color={theme.brandInk} size={22} />
            </IconButton>
          )
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }} keyboardShouldPersistTaps="handled">
          <Card highlighted={task.reviewStatus === "pending"} style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: strongColumn(column?.color) }} />
              <Text variant="label">{column?.name ?? task.status}</Text>
              {!readOnly && (
                <Pressable accessibilityRole="button" onPress={() => setMoving(true)} hitSlop={8} style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <ArrowRightLeft size={15} color={theme.brandInk} />
                  <Text variant="label" color={theme.brandInk}>
                    Mover
                  </Text>
                </Pressable>
              )}
            </View>
            <ReviewStamp status={task.reviewStatus} large />
            {task.reviewStatus === "pending" && (
              <Text variant="small" color={theme.muted}>
                {canReview ? "Revisa la evidencia y decide." : "Esperando el visto bueno del supervisor."}
              </Text>
            )}
            {task.reviewStatus === "rejected" && (
              <Text variant="small" color={theme.muted}>
                Revisa los comentarios, corrige y vuelve a pedir revisión.
              </Text>
            )}
            {(task.reviewStatus === "pending" || (canReview && task.evidence.length > 0)) && <EvidenceCheck taskId={task._id} version={task.updatedAt} />}
            {canReview && task.reviewStatus === "pending" && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button title="Rechazar" kind="secondary" icon={<X size={16} color={theme.ink} />} style={{ flex: 1 }} loading={busy === "reject"} onPress={reject} />
                <Button title="Aprobar" icon={<Check size={16} color={theme.onBrand} />} style={{ flex: 1 }} loading={busy === "approve"} onPress={() => act("approve", () => api.approve(task._id), "ok")} />
              </View>
            )}
            {canRequestReview && (
              <Button title="Pedir revisión" kind="secondary" loading={busy === "review"} onPress={() => act("review", () => api.requestReview(task._id), "ok")} />
            )}
            {blockedBy.length > 0 && (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
                <Link2 size={15} color={theme.attention} style={{ marginTop: 2 }} />
                <Text variant="small" color={theme.attention} style={{ flex: 1 }}>
                  Espera a: {blockedBy.map((item) => `"${item!.title}"`).join(", ")}
                </Text>
              </View>
            )}
          </Card>

          {(task.clientReview || canReview) && <ClientReview task={task} canSend={canReview} onTaskUpdated={putTask} />}

          <Section title={`Evidencia${task.evidence.length ? ` (${task.evidence.length})` : ""}`}>
            {reviewColumn && !task.evidence.length && (
              <Text variant="small" color={theme.muted}>
                Esta columna pide evidencia antes de que la tarea pueda avanzar.
              </Text>
            )}
            {!readOnly && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button
                  title="Tomar foto"
                  kind="highlight"
                  size="lg"
                  icon={<Camera size={20} color={theme.onHighlight} />}
                  style={{ flex: 1.4 }}
                  onPress={() => void capture("camera")}
                  accessibilityHint="Abre la cámara. La foto se guarda con la fecha, la hora y la ubicación."
                />
                <Button title="Galería" kind="secondary" size="lg" icon={<Images size={18} color={theme.ink} />} style={{ flex: 1 }} onPress={() => void capture("gallery")} />
              </View>
            )}
            <PendingEvidence taskId={task._id} userId={userId} />
            {task.evidence.length > 0 ? (
              <EvidenceGallery files={task.evidence} names={names} />
            ) : (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", padding: 14, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: theme.lineStrong }}>
                <MapPin size={16} color={theme.faint} />
                <Text variant="small" color={theme.muted} style={{ flex: 1 }}>
                  Las fotos quedan con fecha, hora y ubicación.
                </Text>
              </View>
            )}
          </Section>

          {(task.description || task.dueDate || task.assignees.length > 0 || !readOnly) && (
            <Section title="Detalles">
              {task.description ? <Text variant="body">{task.description}</Text> : null}
              <View style={{ gap: 10 }}>
                {(task.assignees.length > 0 || !readOnly) && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {task.assignees.map((id) => (
                      <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.surface, paddingRight: 10, borderRadius: 99, borderWidth: 1, borderColor: theme.line }}>
                        <Avatar name={names[id]} size={26} />
                        <Text variant="small">{names[id] ?? "Persona"}</Text>
                      </View>
                    ))}
                    {!readOnly && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={task.assignees.length ? "Cambiar responsables" : "Asignar responsables"}
                        onPress={() => setAssigning(true)}
                        hitSlop={6}
                        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 99, borderWidth: 1, borderStyle: "dashed", borderColor: theme.lineStrong, opacity: pressed ? 0.7 : 1 })}
                      >
                        <UserPlus size={15} color={theme.brandInk} />
                        <Text variant="small" color={theme.brandInk}>
                          {task.assignees.length ? "Cambiar" : "Asignar"}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
                {task.dueDate && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <CalendarDays size={15} color={theme.muted} />
                    <Text variant="small" color={theme.muted}>
                      Vence el {formatDay(task.dueDate)}
                    </Text>
                  </View>
                )}
                {!readOnly && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => act("timer", () => api.toggleTimer(task._id))}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      padding: 12,
                      borderRadius: radius.md,
                      backgroundColor: task.timerStartTime ? theme.highlight : theme.surface,
                      borderWidth: 1,
                      borderColor: task.timerStartTime ? theme.highlight : theme.line,
                      opacity: pressed ? 0.85 : 1,
                    })}
                  >
                    {task.timerStartTime ? <Pause size={18} color={theme.onHighlight} /> : <Play size={18} color={theme.brandInk} />}
                    <Text variant="label" color={task.timerStartTime ? theme.onHighlight : theme.ink} style={{ flex: 1 }}>
                      {task.timerStartTime ? "Cronómetro en marcha" : "Iniciar cronómetro"}
                    </Text>
                    <Text variant="small" color={task.timerStartTime ? theme.onHighlight : theme.muted} style={{ fontVariant: ["tabular-nums"] }}>
                      {formatMinutes(spent)}
                      {task.timeEstimate ? ` de ${formatMinutes(task.timeEstimate)}` : ""}
                    </Text>
                  </Pressable>
                )}
              </View>
            </Section>
          )}

          {task.checklist.length > 0 && (
            <Section title={`Checklist ${task.checklist.filter((item) => item.done).length}/${task.checklist.length}`}>
              <View style={{ backgroundColor: theme.surface, borderRadius: radius.md, borderWidth: 1, borderColor: theme.line }}>
                {task.checklist.map((item, index) => (
                  <Pressable
                    key={item._id ?? index}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.done, disabled: readOnly }}
                    disabled={readOnly}
                    onPress={() => toggleCheck(index)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderTopWidth: index ? 1 : 0, borderTopColor: theme.line }}
                  >
                    {item.done ? <SquareCheck size={22} color={theme.ok} /> : <Square size={22} color={theme.faint} />}
                    <Text variant="body" style={{ flex: 1, textDecorationLine: item.done ? "line-through" : "none", color: item.done ? theme.muted : theme.ink }}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Section>
          )}

          <Section title="Comentarios">
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder={canReview && task.reviewStatus === "pending" ? "Comenta o explica un rechazo" : "Escribe un comentario"}
                placeholderTextColor={theme.faint}
                multiline
                accessibilityLabel="Comentario"
                style={{ flex: 1, minHeight: 46, maxHeight: 120, borderRadius: radius.md, borderWidth: 1, borderColor: theme.lineStrong, backgroundColor: theme.surface, paddingHorizontal: 12, paddingVertical: 12, fontFamily: fonts.body, fontSize: 15, color: theme.ink }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enviar comentario"
                disabled={!comment.trim() || busy === "comment"}
                onPress={sendComment}
                style={{ width: 46, height: 46, borderRadius: radius.md, backgroundColor: comment.trim() ? theme.brand : theme.sunken, alignItems: "center", justifyContent: "center" }}
              >
                <Send size={18} color={comment.trim() ? theme.onBrand : theme.faint} />
              </Pressable>
            </View>
            {comments.length === 0 ? (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <MessageSquare size={15} color={theme.faint} />
                <Text variant="small" color={theme.muted}>
                  Aún no hay comentarios.
                </Text>
              </View>
            ) : (
              comments.map((item) => {
                const authorId = typeof item.author === "string" ? item.author : item.author._id
                const authorName = typeof item.author === "string" ? names[item.author] : item.author.name
                return (
                  <View key={item._id} style={{ flexDirection: "row", gap: 10 }}>
                    <Avatar name={authorName ?? authorId} size={30} />
                    <View style={{ flex: 1, backgroundColor: theme.surface, borderRadius: radius.md, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.line }}>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <Text variant="label" style={{ fontSize: 13 }}>
                          {authorName ?? "Alguien del equipo"}
                        </Text>
                        <Text variant="caption" color={theme.faint}>
                          {new Date(item.createdAt).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </Text>
                      </View>
                      <Text variant="small">{item.text}</Text>
                    </View>
                  </View>
                )
              })
            )}
          </Section>
        </ScrollView>
      </KeyboardAvoidingView>

      <AssigneesSheet
        key={assigning ? "abierta" : "cerrada"}
        open={assigning}
        members={members}
        selected={task.assignees}
        currentUserId={userId}
        saving={busy === "assignees"}
        onClose={() => setAssigning(false)}
        onSave={(ids) => void act("assignees", () => api.updateTask(task._id, { assignees: ids }), "ok").then(() => setAssigning(false))}
      />
      <MoveSheet task={moving ? task : null} columns={columns} tasks={tasks} onClose={() => setMoving(false)} onMove={move} />
      <EvidencePreview key={photo?.uri ?? "vacia"} photo={photo} uploading={uploading} onCancel={() => setPhoto(null)} onConfirm={upload} />
    </View>
  )
}

export default function TaskScreen() {
  const { id, board } = useLocalSearchParams<{ id: string; board?: string }>()
  const [boardId, setBoardId] = useState(board ?? null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (boardId) return
    api.task(id).then(
      (task) => setBoardId(task.board),
      (err) => setError(errorMessage(err, "No se pudo abrir la tarea.")),
    )
  }, [id, boardId])

  if (error)
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Tarea" back />
        <ErrorNotice message={error} />
      </View>
    )
  if (!boardId) return <Loading label="Cargando tarea" />
  return <TaskDetail taskId={id} boardId={boardId} />
}
