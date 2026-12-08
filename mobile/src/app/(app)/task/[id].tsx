import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { Image } from "expo-image"
import * as Haptics from "expo-haptics"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ArrowRightLeft, Ban, CalendarDays, UserPlus, Camera, Check, FileDown, Hand, Images, Link2, MapPin, MessageSquare, Pause, Play, Send, Square, SquareCheck, Star, Undo2 } from "lucide-react-native"
import { AssigneesSheet } from "@/components/AssigneesSheet"
import { ClientReview } from "@/components/ClientReview"
import { PendingEvidence } from "@/components/PendingEvidence"
import { ReasonSheet } from "@/components/ReasonSheet"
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
import { BLOCK_LABELS, columnNeedsEvidence, formatMinutes, formatSpan, hasWorked, liveMinutes, openSessions, responsibleOf, sessionOf, submitProblems } from "@/lib/taskState"
import type { BlockKind, BoardColumn, Task } from "@/lib/types"
import { useBoard } from "@/lib/useBoard"
import { enqueueEvidence, flushQueue, isPending, onEvidenceUploaded, queueAvailable } from "@/lib/uploadQueue"

const BLOCK_OPTIONS = (Object.keys(BLOCK_LABELS) as BlockKind[]).map((value) => ({ value, label: BLOCK_LABELS[value] }))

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
  const [rejecting, setRejecting] = useState(false)
  const [blocking, setBlocking] = useState(false)

  const task = tasks.find((item) => item._id === taskId)
  const running = Boolean(task && (openSessions(task).length > 0 || task.timerStartTime || task.reviewStatus === "pending"))

  useEffect(() => onEvidenceUploaded((updated) => updated._id === taskId && putTask(updated)), [taskId, putTask])

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [running])

  if (loading) return <Loading label="Cargando tarea" />
  if (!board || !task)
    return (
      <View style={{ flex: 1 }}>
        <ScreenHeader title="Tarea" back />
        <ErrorNotice message={error ?? "Esta tarea ya no existe en el tablero."} onRetry={error ? refresh : undefined} />
      </View>
    )

  const column = columns.find((item) => item.key === task.status)
  const reviewColumn = columnNeedsEvidence(board, column)
  const isDone = Boolean(column?.isDoneColumn)
  const canRequestReview = !readOnly && !isDone && (task.reviewStatus === "none" || task.reviewStatus === "rejected" || !task.reviewStatus)
  const mySession = sessionOf(task, userId)
  const responsible = responsibleOf(task)
  const others = openSessions(task).filter((session) => session.user !== userId)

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

  const start = async () => {
    setBusy("work")
    try {
      const result = await api.startTask(task._id)
      putTask(result.task)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      if (result.paused.length) Alert.alert("Trabajo en marcha", `Pausamos "${result.paused[0].title}" para que el tiempo no se cuente dos veces.`)
    } catch (err) {
      Alert.alert("No se pudo empezar", errorMessage(err, "Inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
  }

  const requestReview = () => {
    const problems = submitProblems(board, task)
    if (problems.length) {
      Alert.alert("Aún no se puede enviar a revisión", problems.map((problem) => `• ${problem}`).join("\n"))
      return
    }
    void act("review", () => api.requestReview(task._id), "ok")
  }

  const reject = async (reason: string) => {
    setBusy("reject")
    try {
      putTask(await api.reject(task._id, reason))
      setRejecting(false)
    } catch (err) {
      Alert.alert("No se pudo devolver", errorMessage(err, "Inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
  }

  const block = async (reason: string, kind: BlockKind | undefined) => {
    setBusy("block")
    try {
      putTask(await api.blockTask(task._id, reason, kind ?? "other"))
      setBlocking(false)
    } catch (err) {
      Alert.alert("No se pudo marcar como bloqueada", errorMessage(err, "Inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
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

  const spent = liveMinutes(task, now)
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
            {task.reviewStatus === "pending" && task.reviewRequestedAt && (
              <Text variant="caption" color={theme.muted}>
                Espera revisión hace {formatSpan(now - new Date(task.reviewRequestedAt).getTime())}.
              </Text>
            )}
            {task.reviewStatus === "rejected" && (
              <View style={{ backgroundColor: theme.dangerSoft, borderRadius: radius.md, padding: 12, gap: 4 }}>
                <Text variant="label">Devuelta para corregir{task.reviewedBy && names[task.reviewedBy] ? ` por ${names[task.reviewedBy]}` : ""}</Text>
                <Text variant="small">{task.reviewNote || "No se indicó el motivo. Revisa los comentarios o pregunta a quien revisó."}</Text>
              </View>
            )}
            {task.blocked && (
              <View style={{ backgroundColor: theme.dangerSoft, borderRadius: radius.md, padding: 12, gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Ban size={15} color={theme.danger} />
                  <Text variant="label" color={theme.danger}>
                    Bloqueada: {BLOCK_LABELS[task.blocked.kind].toLowerCase()}
                  </Text>
                </View>
                <Text variant="small">{task.blocked.reason}</Text>
                <Text variant="caption" color={theme.muted}>
                  Desde hace {formatSpan(now - new Date(task.blocked.since).getTime())}
                  {names[task.blocked.by] ? `, lo marcó ${names[task.blocked.by]}` : ""}.
                </Text>
                {!readOnly && <Button title="Quitar bloqueo" kind="secondary" size="sm" loading={busy === "unblock"} onPress={() => act("unblock", () => api.unblockTask(task._id), "ok")} />}
              </View>
            )}
            {!readOnly && !isDone && task.reviewStatus !== "pending" && !task.blocked && blockedBy.length === 0 && (
              mySession ? (
                <Button
                  title={`Pausar · ${formatMinutes(Math.floor((now - new Date(mySession.startedAt).getTime()) / 60_000))}`}
                  kind="highlight"
                  size="lg"
                  icon={<Pause size={18} color={theme.onHighlight} />}
                  loading={busy === "work"}
                  onPress={() => act("work", () => api.pauseTask(task._id), "ok")}
                  accessibilityHint="Detiene tu registro de tiempo en esta tarea."
                />
              ) : (
                <Button
                  title={hasWorked(task) ? "Continuar" : "Empezar tarea"}
                  size="lg"
                  icon={<Play size={18} color={theme.onBrand} />}
                  loading={busy === "work"}
                  onPress={() => void start()}
                  accessibilityHint="Te asigna la tarea si no tiene a nadie, la pasa a en progreso y empieza a contar tu tiempo."
                />
              )
            )}
            {mySession && (task.reviewStatus === "pending" || task.blocked) ? (
              <Button title="Pausar mi trabajo" kind="secondary" icon={<Pause size={16} color={theme.ink} />} loading={busy === "work"} onPress={() => act("work", () => api.pauseTask(task._id), "ok")} />
            ) : null}
            {others.length > 0 && (
              <Text variant="caption" color={theme.muted}>
                {others.map((session) => names[session.user] ?? "Alguien").join(", ")} {others.length === 1 ? "está trabajando" : "están trabajando"} en esta tarea ahora.
              </Text>
            )}
            {!readOnly && !isDone && !responsible && (
              <Button title="Tomar tarea" kind="secondary" icon={<Hand size={16} color={theme.ink} />} loading={busy === "take"} onPress={() => act("take", () => api.takeTask(task._id), "ok")} />
            )}
            {(task.reviewStatus === "pending" || (canReview && task.evidence.length > 0)) && <EvidenceCheck taskId={task._id} version={task.updatedAt} />}
            {canReview && task.reviewStatus === "pending" && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button title="Devolver" kind="secondary" icon={<Undo2 size={16} color={theme.ink} />} style={{ flex: 1 }} loading={busy === "reject"} onPress={() => setRejecting(true)} />
                <Button title="Aprobar" icon={<Check size={16} color={theme.onBrand} />} style={{ flex: 1 }} loading={busy === "approve"} onPress={() => act("approve", () => api.approve(task._id), "ok")} />
              </View>
            )}
            {canRequestReview && (
              <Button title="Enviar a revisión" kind="secondary" icon={<Send size={16} color={theme.ink} />} loading={busy === "review"} onPress={requestReview} />
            )}
            {blockedBy.length > 0 && (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
                <Link2 size={15} color={theme.attention} style={{ marginTop: 2 }} />
                <Text variant="small" color={theme.attention} style={{ flex: 1 }}>
                  Espera a: {blockedBy.map((item) => `"${item!.title}"`).join(", ")}
                </Text>
              </View>
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
              <View>
                <Text variant="caption" color={theme.muted}>
                  Trabajo activo
                </Text>
                <Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
                  {formatMinutes(spent)}
                  {task.timeEstimate ? ` de ${formatMinutes(task.timeEstimate)}` : ""}
                </Text>
              </View>
              <View>
                <Text variant="caption" color={theme.muted}>
                  {task.completedAt ? "Duración total" : "Abierta hace"}
                </Text>
                <Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
                  {formatSpan((task.completedAt ? new Date(task.completedAt).getTime() : now) - new Date(task.createdAt ?? task.updatedAt).getTime())}
                </Text>
              </View>
            </View>
            {!readOnly && !isDone && !task.blocked && (
              <Pressable accessibilityRole="button" onPress={() => setBlocking(true)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
                <Ban size={14} color={theme.muted} />
                <Text variant="small" color={theme.muted}>
                  Algo me impide avanzar
                </Text>
              </Pressable>
            )}
          </Card>

          {(task.clientReview || canReview) && <ClientReview task={task} canSend={canReview} onTaskUpdated={putTask} />}

          <Section title={`Evidencia${task.evidence.length ? ` (${task.evidence.length})` : ""}`}>
            {task.evidenceHint ? (
              <Text variant="small">
                <Text variant="label">Se espera: </Text>
                {task.evidenceHint}
              </Text>
            ) : null}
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
                        {id === responsible && (
                          <View accessible accessibilityLabel="Responsable de la tarea" style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                            <Star size={12} color={theme.brandInk} fill={theme.brandInk} />
                            <Text variant="caption" color={theme.brandInk}>
                              Responde
                            </Text>
                          </View>
                        )}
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
                placeholder="Escribe un comentario"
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
      <MoveSheet task={moving ? task : null} board={board} columns={columns} tasks={tasks} onClose={() => setMoving(false)} onMove={move} />
      <ReasonSheet
        key={rejecting ? "devolver-abierta" : "devolver-cerrada"}
        open={rejecting}
        title="Devolver para corregir"
        description="El motivo queda en la tarea y se avisa a quien la lleva."
        placeholder="Ej.: falta la foto del sello inferior"
        confirmLabel="Devolver tarea"
        saving={busy === "reject"}
        onClose={() => setRejecting(false)}
        onConfirm={(reason) => void reject(reason)}
      />
      <ReasonSheet
        key={blocking ? "bloqueo-abierto" : "bloqueo-cerrado"}
        open={blocking}
        title="Marcar como bloqueada"
        description="La tarea se queda en su columna, se pausa el trabajo y se avisa al dueño y a los supervisores."
        placeholder="Ej.: no llegó el vidrio templado"
        confirmLabel="Marcar bloqueada"
        options={BLOCK_OPTIONS}
        saving={busy === "block"}
        onClose={() => setBlocking(false)}
        onConfirm={(reason, kind) => void block(reason, kind)}
      />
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
