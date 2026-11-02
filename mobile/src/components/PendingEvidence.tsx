import { ActivityIndicator, Alert, Pressable, View } from "react-native"
import { Image } from "expo-image"
import { CloudOff, RotateCw, Trash2 } from "lucide-react-native"
import { Text } from "./ui"
import { radius, useTheme } from "@/lib/theme"
import { discardUpload, retryUpload, usePendingUploads, type PendingUpload } from "@/lib/uploadQueue"

const time = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })

export const PendingEvidence = ({ taskId, userId }: { taskId: string; userId?: string }) => {
  const theme = useTheme()
  const { items, uploadingId } = usePendingUploads(userId, taskId)
  if (items.length === 0) return null

  const discard = (item: PendingUpload) =>
    Alert.alert("¿Descartar la foto?", "Se borra del teléfono y no se subirá.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => discardUpload(item.id) },
    ])

  return (
    <View style={{ gap: 8 }}>
      {items.map((item) => {
        const uploading = item.id === uploadingId
        return (
          <View
            key={item.id}
            style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: 10, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: item.failed ? theme.danger : theme.lineStrong, backgroundColor: theme.surface }}
          >
            <Image source={{ uri: item.photo.uri }} style={{ width: 52, height: 52, borderRadius: 8 }} contentFit="cover" accessibilityIgnoresInvertColors />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {uploading ? <ActivityIndicator size="small" color={theme.brandInk} /> : <CloudOff size={15} color={item.failed ? theme.danger : theme.muted} />}
                <Text variant="label" color={item.failed ? theme.danger : theme.ink}>
                  {uploading ? "Subiendo…" : item.failed ? "No se pudo subir" : "Esperando señal"}
                </Text>
              </View>
              <Text variant="caption" color={theme.muted}>
                {item.failed ?? `Tomada a las ${time(item.photo.takenAt)}. Se subirá sola, con su hora y ubicación originales.`}
              </Text>
            </View>
            {!uploading && (
              <View style={{ flexDirection: "row", gap: 4 }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Reintentar ahora" hitSlop={8} onPress={() => void retryUpload(item.id, userId)} style={{ padding: 6 }}>
                  <RotateCw size={18} color={theme.brandInk} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Descartar foto" hitSlop={8} onPress={() => discard(item)} style={{ padding: 6 }}>
                  <Trash2 size={18} color={theme.danger} />
                </Pressable>
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

export const PendingUploadsBanner = ({ userId }: { userId?: string }) => {
  const theme = useTheme()
  const { items, uploadingId } = usePendingUploads(userId)
  if (items.length === 0) return null
  const failed = items.filter((item) => item.failed).length
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center", padding: 12, borderRadius: radius.md, backgroundColor: failed ? theme.dangerSoft : theme.attentionSoft }}>
      {uploadingId ? <ActivityIndicator size="small" color={theme.attention} /> : <CloudOff size={16} color={failed ? theme.danger : theme.attention} />}
      <Text variant="small" style={{ flex: 1 }}>
        {items.length === 1 ? "1 foto espera señal para subirse." : `${items.length} fotos esperan señal para subirse.`}
        {failed ? ` ${failed === 1 ? "Una tuvo un problema" : `${failed} tuvieron un problema`}: revísala en su tarea.` : " No cierres sesión hasta que terminen."}
      </Text>
    </View>
  )
}
