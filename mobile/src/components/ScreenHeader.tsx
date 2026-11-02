import type React from "react"
import { View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { router } from "expo-router"
import { ChevronLeft } from "lucide-react-native"
import { IconButton, Text } from "./ui"
import { useTheme } from "@/lib/theme"

export const ScreenHeader = ({
  title,
  eyebrow,
  back,
  right,
  deep,
  children,
}: {
  title: string
  eyebrow?: string
  back?: boolean
  right?: React.ReactNode
  deep?: boolean
  children?: React.ReactNode
}) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const fg = deep ? theme.onDeep : theme.ink
  return (
    <View style={{ backgroundColor: deep ? theme.deep : theme.canvas, paddingTop: insets.top + 6, paddingHorizontal: back ? 8 : 20, paddingBottom: 14, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 }}>
        {back && (
          <IconButton label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} tone={deep ? "onDeep" : undefined}>
            <ChevronLeft color={fg} size={26} />
          </IconButton>
        )}
        <View style={{ flex: 1 }}>
          {eyebrow && (
            <Text variant="caption" color={deep ? theme.onDeepMuted : theme.muted} numberOfLines={1}>
              {eyebrow}
            </Text>
          )}
          <Text variant={back ? "heading" : "title"} color={fg} numberOfLines={2} accessibilityRole="header" style={back ? { fontSize: 20, lineHeight: 24 } : undefined}>
            {title}
          </Text>
        </View>
        {right}
      </View>
      {children && <View style={{ paddingHorizontal: back ? 12 : 0 }}>{children}</View>}
    </View>
  )
}
