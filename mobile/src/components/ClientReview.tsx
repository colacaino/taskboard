import { useState } from "react"
import { Alert, Modal, Pressable, Share, View } from "react-native"
import { Send, UserCheck } from "lucide-react-native"
import { Button, Field, Text } from "./ui"
import { api, errorMessage } from "@/lib/api"
import { radius, useTheme } from "@/lib/theme"
import type { Task } from "@/lib/types"

const day = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" })

export const ClientReview = ({ task, canSend, onTaskUpdated }: { task: Task; canSend: boolean; onTaskUpdated: (task: Task) => void }) => {
  const theme = useTheme()
  const review = task.clientReview
  const [open, setOpen] = useState(false)
  const [clientName, setClientName] = useState(review?.clientName ?? "")
  const [sending, setSending] = useState(false)

  if (!review && !canSend) return null

  const send = async () => {
    setSending(true)
    try {
      const result = await api.createClientLink(task._id, clientName.trim(), 14)
      onTaskUpdated(result.task)
      setOpen(false)
      await Share.share({ message: `Hola ${clientName.trim()}, te comparto el avance de "${task.title}" para que lo revises y lo apruebes: ${result.url}` })
    } catch (err) {
      Alert.alert("No se pudo crear el enlace", errorMessage(err, "Inténtalo de nuevo."))
    } finally {
      setSending(false)
    }
  }

  const status =
    !review
      ? { text: "Aún no se envía al cliente", color: theme.muted }
      : review.status === "pending"
        ? { text: `Esperando a ${review.clientName} desde el ${day(review.requestedAt)}`, color: theme.brandInk }
        : review.status === "approved"
          ? { text: `${review.decidedBy} (${review.clientName}) aprobó${review.decidedAt ? ` el ${day(review.decidedAt)}` : ""}`, color: theme.ok }
          : { text: `${review.decidedBy} (${review.clientName}) pidió cambios${review.decidedAt ? ` el ${day(review.decidedAt)}` : ""}`, color: theme.danger }

  return (
    <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <UserCheck size={17} color={theme.brandInk} />
        <Text variant="small" color={status.color} style={{ flex: 1, fontFamily: "SchibstedGrotesk_600SemiBold" }}>
          {status.text}
        </Text>
      </View>
      {review?.comment && (
        <Text variant="small" style={{ borderLeftWidth: 3, borderLeftColor: theme.lineStrong, paddingLeft: 10 }}>
          {review.comment}
        </Text>
      )}
      {canSend && (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "flex-start" }} hitSlop={8}>
          <Send size={15} color={theme.brandInk} />
          <Text variant="label" color={theme.brandInk}>
            {review ? "Enviar de nuevo al cliente" : "Enviar al cliente para aprobación"}
          </Text>
        </Pressable>
      )}

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(17,12,36,0.45)" }} onPress={() => setOpen(false)} accessibilityLabel="Cerrar" />
        <View style={{ backgroundColor: theme.canvas, padding: 24, paddingBottom: 40, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 16 }}>
          <Text variant="title">Enviar al cliente</Text>
          <Text variant="small" color={theme.muted}>
            El cliente verá esta tarea y sus fotos, y podrá aprobar o pedir cambios sin crear cuenta. El enlace vence en 14 días.
          </Text>
          <Field label="Cliente" value={clientName} onChangeText={setClientName} placeholder="Inmobiliaria Pacífico" />
          <Button title="Crear enlace y compartir" size="lg" loading={sending} disabled={clientName.trim().length < 2} onPress={() => void send()} />
        </View>
      </Modal>
    </View>
  )
}
