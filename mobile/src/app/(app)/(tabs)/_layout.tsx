import { useEffect, useState } from "react"
import { Tabs } from "expo-router"
import { Bell, CircleUser, LayoutGrid, ListChecks } from "lucide-react-native"
import { api } from "@/lib/api"
import { useLoader } from "@/lib/useLoader"
import { useSocket } from "@/lib/socket"
import { fonts, useTheme } from "@/lib/theme"

export default function TabsLayout() {
  const theme = useTheme()
  const socket = useSocket()
  const { data, reload } = useLoader("avisos-sin-leer", () => api.notifications(), "")
  const [arrived, setArrived] = useState(0)
  const unread = (data ?? []).filter((item) => !item.isRead).length + arrived
  const refreshUnread = () => {
    setArrived(0)
    reload()
  }

  useEffect(() => {
    if (!socket) return
    const onNew = () => setArrived((value) => value + 1)
    socket.on("notification:new", onNew)
    socket.on("connect", reload)
    return () => {
      socket.off("notification:new", onNew)
      socket.off("connect", reload)
    }
  }, [socket, reload])

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.brand,
        tabBarInactiveTintColor: theme.faint,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.line },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
      }}
      screenListeners={{ focus: refreshUnread }}
    >
      <Tabs.Screen name="index" options={{ title: "Tableros", tabBarIcon: ({ color, size }) => <LayoutGrid color={color} size={size - 2} /> }} />
      <Tabs.Screen name="my-tasks" options={{ title: "Mis tareas", tabBarIcon: ({ color, size }) => <ListChecks color={color} size={size - 2} /> }} />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Avisos",
          tabBarIcon: ({ color, size }) => <Bell color={color} size={size - 2} />,
          tabBarBadge: unread ? (unread > 9 ? "9+" : unread) : undefined,
          tabBarBadgeStyle: { backgroundColor: theme.highlight, color: theme.onHighlight, fontFamily: fonts.bold, fontSize: 10 },
        }}
      />
      <Tabs.Screen name="account" options={{ title: "Cuenta", tabBarIcon: ({ color, size }) => <CircleUser color={color} size={size - 2} /> }} />
    </Tabs>
  )
}
