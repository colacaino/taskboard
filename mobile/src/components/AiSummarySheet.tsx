import { useEffect, useState } from "react"
import { Modal, Pressable, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { AlertTriangle, CheckCircle2, Sparkles, X } from "lucide-react-native"
import { Button, ErrorNotice, IconButton, Loading, Text } from "./ui"
import { api, errorMessage } from "@/lib/api"
import { radius, useTheme } from "@/lib/theme"
import type { BoardSummary, Task } from "@/lib/types"

export const AiSummarySheet = ({ boardId, open, onClose, tasks, onOpenTask }: { boardId: string; open: boolean; onClose: () => void; tasks: Task[]; onOpenTask: (task: Task) => void }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [data, setData] = useState<BoardSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = (force: boolean) => {
    setLoading(true)
    setError(null)
    api.aiSummary(boardId, force).then(
      (result) => {
        setData(result)
        setLoading(false)
      },
      (err: unknown) => {
        setError(errorMessage(err, "No se pudo generar el resumen."))
        setLoading(false)
      },
    )
  }

  useEffect(() => {
    if (!open) return
    let alive = true
    api.aiSummary(boardId, false).then(
      (result) => alive && setData(result),
      (err: unknown) => alive && setError(errorMessage(err, "No se pudo generar el resumen.")),
    )
    return () => {
      alive = false
    }
  }, [open, boardId])

  const summary = data?.summary
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.canvas, paddingTop: insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
          <Sparkles size={20} color={theme.brandInk} />
          <Text variant="heading" style={{ flex: 1 }}>
            Resumen del tablero
          </Text>
          <IconButton label="Cerrar resumen" onPress={onClose}>
            <X size={24} color={theme.ink} />
          </IconButton>
        </View>
        {error && <ErrorNotice message={error} onRetry={() => load(false)} />}
        {!summary && !error && <Loading label="Leyendo el tablero…" />}
        {summary && data && (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 18, opacity: loading ? 0.6 : 1 }}>
            <Text variant="title" style={{ fontSize: 22, lineHeight: 27 }}>
              {summary.headline}
            </Text>
            <Text variant="body" color={theme.muted}>
              {summary.progress}
            </Text>
            {summary.risks.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text variant="label">Pide atención</Text>
                {summary.risks.map((risk) => (
                  <View key={risk.title} style={{ backgroundColor: theme.attentionSoft, borderRadius: radius.md, padding: 12, gap: 4 }}>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <AlertTriangle size={16} color={theme.attention} style={{ marginTop: 2 }} />
                      <Text variant="label" style={{ flex: 1 }}>
                        {risk.title}
                      </Text>
                    </View>
                    <Text variant="small" color={theme.muted} style={{ paddingLeft: 24 }}>
                      {risk.detail}
                    </Text>
                    {risk.taskIds
                      .map((taskId) => tasks.find((task) => task._id === taskId))
                      .filter((task): task is Task => Boolean(task))
                      .map((task) => (
                        <Pressable key={task._id} accessibilityRole="link" onPress={() => onOpenTask(task)} style={{ paddingLeft: 24, paddingTop: 4 }}>
                          <Text variant="small" color={theme.brandInk} style={{ fontFamily: "SchibstedGrotesk_600SemiBold" }}>
                            Ver {`"${task.title}"`}
                          </Text>
                        </Pressable>
                      ))}
                  </View>
                ))}
              </View>
            )}
            {summary.highlights.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text variant="label">Avances</Text>
                {summary.highlights.map((item) => (
                  <View key={item} style={{ flexDirection: "row", gap: 8 }}>
                    <CheckCircle2 size={16} color={theme.ok} style={{ marginTop: 2 }} />
                    <Text variant="body" style={{ flex: 1 }}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {summary.nextSteps.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text variant="label">Próximos pasos</Text>
                {summary.nextSteps.map((step, index) => (
                  <View key={step} style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
                      <Text variant="caption" color={theme.brandInk}>
                        {index + 1}
                      </Text>
                    </View>
                    <Text variant="body" style={{ flex: 1 }}>
                      {step}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <Text variant="caption" color={theme.faint}>
              {data.cached ? "Sin cambios desde el último resumen" : "Recién generado"}
              {data.quota ? ` · quedan ${data.quota.remaining} de ${data.quota.limit} consultas hoy` : ""}
              {data.provider === "local" ? ` · Hecho por el ${(data.engine.charAt(0).toLowerCase() + data.engine.slice(1))}.` : ` · Generado con ${data.engine}: revísalo antes de compartirlo.`}
            </Text>
            <Button title="Actualizar" kind="secondary" loading={loading} onPress={() => load(true)} />
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}
