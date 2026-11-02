import { useEffect } from "react"
import { FlatList, Pressable, RefreshControl, View } from "react-native"
import { router } from "expo-router"
import { Bell, CheckCheck, CircleAlert, CircleCheck, Info, Megaphone } from "lucide-react-native"
import { ScreenHeader } from "@/components/ScreenHeader"
import { EmptyState, ErrorNotice, IconButton, Loading, Text } from "@/components/ui"
import { api } from "@/lib/api"
import { useSocket } from "@/lib/socket"
import { radius, useTheme } from "@/lib/theme"
import type { Notification } from "@/lib/types"
import { useLoader } from "@/lib/useLoader"

const ago = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return "ahora"
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round(hours / 24)
  return days === 1 ? "ayer" : `hace ${days} días`
}

export default function NotificationsScreen() {
  const theme = useTheme()
  const socket = useSocket()
  const loader = useLoader("avisos", () => api.notifications(), "No se pudieron cargar tus avisos.")
  const { setData } = loader

  useEffect(() => {
    if (!socket) return
    const onNew = (notification: Notification) => setData((prev) => [notification, ...(prev ?? [])])
    socket.on("notification:new", onNew)
    return () => {
      socket.off("notification:new", onNew)
    }
  }, [socket, setData])

  const icon = (kind: Notification["kind"]) =>
    kind === "success" ? <CircleCheck size={20} color={theme.ok} /> : kind === "warning" ? <CircleAlert size={20} color={theme.danger} /> : kind === "admin" ? <Megaphone size={20} color={theme.brandInk} /> : <Info size={20} color={theme.brandInk} />

  const open = (item: Notification) => {
    if (!item.isRead) {
      setData((prev) => prev?.map((entry) => (entry._id === item._id ? { ...entry, isRead: true } : entry)) ?? prev)
      void api.readNotification(item._id).catch(() => undefined)
    }
    if (item.entityType === "task" && item.entityId) router.push({ pathname: "/task/[id]", params: { id: item.entityId } })
  }

  const unread = (loader.data ?? []).filter((item) => !item.isRead).length

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        title="Avisos"
        right={
          unread > 0 ? (
            <IconButton
              label="Marcar todos como leídos"
              onPress={() => {
                setData((prev) => prev?.map((entry) => ({ ...entry, isRead: true })) ?? prev)
                void api.readAllNotifications().catch(() => undefined)
              }}
            >
              <CheckCheck color={theme.brandInk} size={22} />
            </IconButton>
          ) : undefined
        }
      />
      {loader.loading ? (
        <Loading label="Cargando avisos" />
      ) : (
        <FlatList
          data={loader.data ?? []}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 8 }}
          refreshControl={<RefreshControl refreshing={loader.refreshing} onRefresh={loader.refresh} tintColor={theme.brand} />}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.isRead ? "" : "Sin leer. "}${item.title}. ${item.message}`}
              onPress={() => open(item)}
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: 12,
                padding: 14,
                borderRadius: radius.md,
                backgroundColor: item.isRead ? theme.surface : theme.brandSoft,
                borderWidth: 1,
                borderColor: item.isRead ? theme.line : theme.brandSoft,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              {icon(item.kind)}
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Text variant="label" style={{ flex: 1 }}>
                    {item.title}
                  </Text>
                  <Text variant="caption" color={theme.faint}>
                    {ago(item.createdAt)}
                  </Text>
                </View>
                <Text variant="small" color={theme.muted}>
                  {item.message}
                </Text>
              </View>
              {!item.isRead && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.highlight, marginTop: 6 }} />}
            </Pressable>
          )}
          ListHeaderComponent={loader.error ? <ErrorNotice message={loader.error} onRetry={loader.refresh} /> : undefined}
          ListEmptyComponent={loader.error ? undefined : <EmptyState icon={<Bell color={theme.brand} size={26} />} title="Sin avisos" body="Te avisaremos cuando comenten o aprueben tus tareas." />}
        />
      )}
    </View>
  )
}
