import { useEffect, useState } from "react"
import { View } from "react-native"
import { AlertTriangle, Info, ShieldAlert, ShieldCheck } from "lucide-react-native"
import { Text } from "./ui"
import { api, type EvidenceCheckResult } from "@/lib/api"
import { radius, useTheme } from "@/lib/theme"

export const EvidenceCheck = ({ taskId, version }: { taskId: string; version: string }) => {
  const theme = useTheme()
  const [check, setCheck] = useState<EvidenceCheckResult | null>(null)

  useEffect(() => {
    let alive = true
    api.evidenceCheck(taskId).then(
      (result) => alive && setCheck(result),
      () => alive && setCheck(null),
    )
    return () => {
      alive = false
    }
  }, [taskId, version])

  if (!check) return null
  const tone =
    check.verdict === "ok"
      ? { bg: theme.okSoft, fg: theme.ok, Icon: ShieldCheck }
      : check.verdict === "alert"
        ? { bg: theme.dangerSoft, fg: theme.danger, Icon: ShieldAlert }
        : { bg: theme.attentionSoft, fg: theme.attention, Icon: AlertTriangle }

  return (
    <View accessibilityLabel={`Pre-revisión: ${check.headline}`} style={{ backgroundColor: tone.bg, borderRadius: radius.md, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <tone.Icon size={18} color={tone.fg} />
        <Text variant="label" style={{ flex: 1 }}>
          {check.headline}
        </Text>
      </View>
      {check.findings.map((finding) => {
        const Icon = finding.level === "alert" ? ShieldAlert : finding.level === "warn" ? AlertTriangle : Info
        const color = finding.level === "alert" ? theme.danger : finding.level === "warn" ? theme.attention : theme.muted
        return (
          <View key={`${finding.code}-${finding.evidenceId ?? ""}`} style={{ flexDirection: "row", gap: 8 }}>
            <Icon size={14} color={color} style={{ marginTop: 3 }} />
            <Text variant="small" color={finding.level === "info" ? theme.muted : theme.ink} style={{ flex: 1 }}>
              {finding.message}
            </Text>
          </View>
        )
      })}
      <Text variant="caption" color={theme.muted}>
        Revisión automática de huellas, ubicaciones y fechas.
      </Text>
    </View>
  )
}
