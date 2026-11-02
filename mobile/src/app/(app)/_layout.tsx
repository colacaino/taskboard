import { useEffect } from "react"
import { AppState } from "react-native"
import { Stack } from "expo-router"
import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"
import { flushQueue } from "@/lib/uploadQueue"

export default function AppLayout() {
  const theme = useTheme()
  const { user } = useAuth()

  useEffect(() => {
    if (!user?.id) return
    const flush = () => void flushQueue(user.id)
    flush()
    const interval = setInterval(flush, 20_000)
    const subscription = AppState.addEventListener("change", (state) => state === "active" && flush())
    return () => {
      clearInterval(interval)
      subscription.remove()
    }
  }, [user?.id])

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.canvas },
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="board/[id]" />
      <Stack.Screen name="task/[id]" options={{ animation: "slide_from_bottom" }} />
    </Stack>
  )
}
