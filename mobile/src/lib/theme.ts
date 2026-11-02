import { useColorScheme } from "react-native"

const light = {
  canvas: "#f3f2f8",
  surface: "#ffffff",
  sunken: "#ebe9f3",
  ink: "#1b1733",
  muted: "#5d5874",
  faint: "#8d89a0",
  line: "#e2dfee",
  lineStrong: "#cdc8de",
  brand: "#4a2bd6",
  brandSoft: "#ece8fe",
  brandInk: "#3218a8",
  onBrand: "#ffffff",
  highlight: "#ffb627",
  onHighlight: "#2b1d00",
  deep: "#1f1452",
  onDeep: "#f4f1ff",
  onDeepMuted: "#b9b0e6",
  ok: "#0f8a5b",
  okSoft: "#dcf3e8",
  danger: "#d93a26",
  dangerSoft: "#fde6e2",
  attention: "#a86a00",
  attentionSoft: "#fff1d6",
}

const dark: typeof light = {
  canvas: "#110c24",
  surface: "#1b1535",
  sunken: "#160f2e",
  ink: "#efecfb",
  muted: "#a7a1c2",
  faint: "#7a7495",
  line: "#2c2550",
  lineStrong: "#3d3466",
  brand: "#8f7bff",
  brandSoft: "#2a2160",
  brandInk: "#c4b6ff",
  onBrand: "#120c2e",
  highlight: "#ffb627",
  onHighlight: "#2b1d00",
  deep: "#1a1238",
  onDeep: "#f4f1ff",
  onDeepMuted: "#b9b0e6",
  ok: "#4cc995",
  okSoft: "#123527",
  danger: "#ff7a66",
  dangerSoft: "#3d1a16",
  attention: "#ffcf73",
  attentionSoft: "#3a2d12",
}

export type Palette = typeof light

export const useTheme = (): Palette => (useColorScheme() === "dark" ? dark : light)

export const fonts = {
  display: "BricolageGrotesque_700Bold",
  displayHeavy: "BricolageGrotesque_800ExtraBold",
  body: "SchibstedGrotesk_400Regular",
  medium: "SchibstedGrotesk_500Medium",
  semibold: "SchibstedGrotesk_600SemiBold",
  bold: "SchibstedGrotesk_700Bold",
}

const TINTS_LIGHT = [
  { bg: "#e7e1ff", fg: "#3b22b0" },
  { bg: "#ffe9bf", fg: "#7a4b00" },
  { bg: "#d4f1ec", fg: "#0b6157" },
  { bg: "#ffe0e6", fg: "#a3203f" },
  { bg: "#dbebff", fg: "#1d4f9c" },
  { bg: "#e5f3cf", fg: "#3f6512" },
]
const TINTS_DARK = [
  { bg: "#2c2456", fg: "#c4b6ff" },
  { bg: "#3a2d12", fg: "#ffcf73" },
  { bg: "#123532", fg: "#7fdccb" },
  { bg: "#3d1a24", fg: "#ff9db0" },
  { bg: "#162a47", fg: "#9cc4ff" },
  { bg: "#22301a", fg: "#b5db82" },
]

export const tintIndex = (value?: string) => {
  let hash = 0
  for (const char of value || "") hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 6
}

export const useTint = () => {
  const scheme = useColorScheme()
  return (value?: string) => (scheme === "dark" ? TINTS_DARK : TINTS_LIGHT)[tintIndex(value)]
}

export const columnColor = (color?: string) => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#e2e8f0")

export const strongColumn = (color?: string) => {
  const n = parseInt(columnColor(color).slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
  }
  hue = Math.round(hue * 60 + 360) % 360
  const saturation = delta < 0.04 ? 12 : 62
  return `hsl(${delta < 0.04 ? 250 : hue}, ${saturation}%, 46%)`
}

export const radius = { sm: 6, md: 10, lg: 14, xl: 20 }
