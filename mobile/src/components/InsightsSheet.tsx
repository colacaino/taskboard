import { useEffect, useState } from "react"
import { Modal, Pressable, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { AlertTriangle, BarChart3, Hourglass, X } from "lucide-react-native"
import { Avatar, Button, ErrorNotice, IconButton, Loading, Text } from "./ui"
import { api, errorMessage } from "@/lib/api"
import { fonts, radius, useTheme } from "@/lib/theme"
import type { BoardInsights } from "@/lib/types"

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 })
const plural = (count: number, one: string, many: string) => `${number.format(count)} ${count === 1 ? one : many}`
const duration = (days: number) => (days < 1 / 24 ? "menos de 1 h" : days < 1 ? `${Math.round(days * 24)} h` : plural(Math.round(days * 10) / 10, "día", "días"))

const Bar = ({ share, color }: { share: number; color: string }) => (
  <View style={{ height: 10, flex: share, backgroundColor: color, borderTopRightRadius: 4, borderBottomRightRadius: 4, minWidth: share > 0 ? 4 : 0 }} />
)

export const InsightsSheet = ({ boardId, open, onClose, onOpenTask }: { boardId: string; open: boolean; onClose: () => void; onOpenTask: (taskId: string) => void }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [data, setData] = useState<BoardInsights | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = () => {
    setLoading(true)
    setError(null)
    api.insights(boardId).then(
      (result) => {
        setData(result)
        setLoading(false)
      },
      (err: unknown) => {
        setError(errorMessage(err, "No se pudieron calcular los indicadores."))
        setLoading(false)
      },
    )
  }

  useEffect(() => {
    if (!open) return
    let alive = true
    api.insights(boardId).then(
      (result) => alive && setData(result),
      (err: unknown) => alive && setError(errorMessage(err, "No se pudieron calcular los indicadores.")),
    )
    return () => {
      alive = false
    }
  }, [open, boardId])

  const bottleneck = data?.columns.find((column) => column.key === data.bottleneck)
  const openColumns = data?.columns.filter((column) => !column.isDone) ?? []
  const maxInColumn = Math.max(1, ...openColumns.map((column) => column.count))
  const maxLoad = Math.max(1, ...(data?.workload.map((person) => person.open) ?? []))

  const stats = data
    ? [
        { label: "Terminadas en 30 días", value: number.format(data.flow.finished30) },
        { label: "De creada a lista", value: data.flow.leadTimeDays === null ? "—" : duration(data.flow.leadTimeDays) },
        { label: "Revisión", value: data.review.medianHours === null ? "—" : duration(data.review.medianHours / 24) },
        { label: "Rechazadas", value: data.review.rejectionRate === null ? "—" : `${Math.round(data.review.rejectionRate * 100)}%` },
      ]
    : []

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.canvas, paddingTop: insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
          <BarChart3 size={20} color={theme.brandInk} />
          <Text variant="heading" style={{ flex: 1 }}>
            Indicadores
          </Text>
          <IconButton label="Cerrar indicadores" onPress={onClose}>
            <X size={24} color={theme.ink} />
          </IconButton>
        </View>
        {error && <ErrorNotice message={error} onRetry={load} />}
        {!data && !error && <Loading label="Calculando…" />}
        {data && (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 22, opacity: loading ? 0.6 : 1 }}>
            {bottleneck && (
              <View style={{ backgroundColor: theme.attentionSoft, borderRadius: radius.md, padding: 12, flexDirection: "row", gap: 8 }}>
                <Hourglass size={16} color={theme.attention} style={{ marginTop: 2 }} />
                <Text variant="small" style={{ flex: 1 }}>
                  El trabajo se está deteniendo en «{bottleneck.name}»: sus tareas llevan {duration(bottleneck.medianDays ?? 0)} ahí.
                </Text>
              </View>
            )}

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {stats.map((stat) => (
                <View key={stat.label} style={{ flexBasis: "47%", flexGrow: 1, backgroundColor: theme.surface, borderRadius: radius.md, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 4 }}>
                  <Text variant="caption" color={theme.muted}>
                    {stat.label}
                  </Text>
                  <Text style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 28 }}>{stat.value}</Text>
                </View>
              ))}
            </View>

            <View style={{ gap: 12 }}>
              <Text variant="label">Dónde se detiene el trabajo</Text>
              {openColumns.map((column) => (
                <View key={column.key} style={{ gap: 6 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text variant="small" style={{ fontFamily: fonts.semibold, flexShrink: 1 }}>
                      {column.name}
                    </Text>
                    <Text variant="caption" color={theme.muted}>
                      {column.count === 0 ? "vacía" : `${plural(column.count, "tarea", "tareas")}, llevan ${duration(column.medianDays ?? 0)}`}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row" }}>
                    <Bar share={column.count / maxInColumn} color={theme.brand} />
                    <View style={{ flex: 1 - column.count / maxInColumn }} />
                  </View>
                </View>
              ))}
              {bottleneck && bottleneck.oldest.length > 0 && (
                <Text variant="caption" color={theme.muted} style={{ marginTop: 4 }}>
                  Las que más llevan en «{bottleneck.name}»
                </Text>
              )}
              {bottleneck?.oldest.map((task) => (
                <Pressable key={task._id} accessibilityRole="link" onPress={() => onOpenTask(task._id)} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 4 }}>
                  <Text variant="small" color={theme.brandInk} style={{ flex: 1, fontFamily: fonts.semibold }}>
                    {task.title}
                  </Text>
                  <Text variant="caption" color={theme.muted}>
                    {duration(task.days)} ahí
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={{ gap: 12 }}>
              <View style={{ gap: 2 }}>
                <Text variant="label">Carga del equipo</Text>
                <Text variant="caption" color={theme.muted}>
                  Tareas abiertas de cada persona, en orden alfabético. Sirve para repartir mejor, no para comparar a nadie.
                </Text>
              </View>
              {data.workload.map((person) => (
                <View key={person._id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Avatar name={person.name} size={28} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text variant="small" style={{ flexShrink: 1 }}>
                        {person.name}
                      </Text>
                      <Text variant="caption" color={theme.muted}>
                        {person.open === 0 ? "sin tareas" : plural(person.open, "abierta", "abiertas")}
                        {person.overdue ? `, ${plural(person.overdue, "vencida", "vencidas")}` : ""}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: 2 }}>
                      {person.open - person.overdue > 0 && <Bar share={(person.open - person.overdue) / maxLoad} color={theme.brand} />}
                      {person.overdue > 0 && <Bar share={person.overdue / maxLoad} color={theme.danger} />}
                      <View style={{ flex: 1 - person.open / maxLoad }} />
                    </View>
                    {person.heavy && (
                      <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
                        <AlertTriangle size={12} color={theme.attention} />
                        <Text variant="caption" color={theme.attention}>
                          Carga alta
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              ))}
              {data.totals.unassigned > 0 && (
                <Text variant="caption" color={theme.muted}>
                  Además hay {plural(data.totals.unassigned, "tarea abierta", "tareas abiertas")} sin responsable.
                </Text>
              )}
            </View>

            {data.review.waitingCount > 0 && (
              <View style={{ gap: 6 }}>
                <Text variant="label">Esperan revisión</Text>
                {data.review.waiting.map((task) => (
                  <Pressable key={task._id} accessibilityRole="link" onPress={() => onOpenTask(task._id)} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 4 }}>
                    <Text variant="small" color={theme.brandInk} style={{ flex: 1, fontFamily: fonts.semibold }}>
                      {task.title}
                    </Text>
                    <Text variant="caption" color={theme.muted}>
                      {duration(task.days)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Text variant="caption" color={theme.faint}>
              Calculado con el historial del tablero. El gráfico semanal completo está en la versión web, en la vista Indicadores.
            </Text>
            <Button title="Actualizar" kind="secondary" loading={loading} onPress={load} />
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}
