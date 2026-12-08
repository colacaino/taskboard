import { Pressable, View } from "react-native"
import { Ban, CalendarDays, Camera, CheckSquare, Link2, Timer } from "lucide-react-native"
import { Avatar, Chip, ReviewStamp, Text } from "./ui"
import { openSessions, responsibleOf } from "@/lib/taskState"
import { radius, useTheme } from "@/lib/theme"
import type { Task } from "@/lib/types"

export const formatDay = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" })

const isOverdue = (task: Task, done: boolean) => Boolean(task.dueDate && !done && new Date(task.dueDate).getTime() < Date.now() - 86_400_000 / 2)

export const TaskCard = ({
  task,
  names,
  done,
  blockedBy = 0,
  boardName,
  onPress,
  onLongPress,
}: {
  task: Task
  names: Record<string, string>
  done?: boolean
  blockedBy?: number
  boardName?: string
  onPress: () => void
  onLongPress?: () => void
}) => {
  const theme = useTheme()
  const checklistDone = task.checklist.filter((item) => item.done).length
  const overdue = isOverdue(task, Boolean(done))
  const running = openSessions(task).length > 0 || Boolean(task.timerStartTime)
  const responsible = responsibleOf(task)
  const people = responsible ? [responsible, ...task.assignees.filter((id) => id !== responsible)] : task.assignees
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={onLongPress ? "Mantén presionado para moverla de columna" : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      style={({ pressed }) => ({
        backgroundColor: theme.surface,
        borderRadius: radius.md,
        padding: 12,
        gap: 8,
        borderWidth: task.reviewStatus === "pending" || running ? 2 : 1,
        borderColor: task.reviewStatus === "pending" || running ? theme.highlight : theme.line,
        shadowColor: "#1f1452",
        shadowOpacity: pressed ? 0.16 : 0.06,
        shadowRadius: pressed ? 12 : 6,
        shadowOffset: { width: 0, height: pressed ? 6 : 2 },
        elevation: pressed ? 5 : 1,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      {boardName && (
        <Text variant="caption" color={theme.muted} numberOfLines={1}>
          {boardName}
        </Text>
      )}
      <ReviewStamp status={task.reviewStatus} />
      {task.blocked && <Chip label="Bloqueada" bg={theme.dangerSoft} fg={theme.danger} icon={<Ban size={12} color={theme.danger} />} />}
      {!responsible && !done && <Chip label="Sin responsable" bg={theme.sunken} fg={theme.muted} />}
      <Text variant="label" style={{ fontSize: 15, lineHeight: 20, textDecorationLine: done ? "line-through" : "none", color: done ? theme.muted : theme.ink }}>
        {task.title}
      </Text>
      {blockedBy > 0 && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Link2 size={13} color={theme.attention} />
          <Text variant="caption" color={theme.attention}>
            Espera {blockedBy === 1 ? "1 tarea" : `${blockedBy} tareas`}
          </Text>
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {task.checklist.length > 0 && (
          <Meta icon={<CheckSquare size={13} color={checklistDone === task.checklist.length ? theme.ok : theme.muted} />} color={checklistDone === task.checklist.length ? theme.ok : theme.muted}>
            {checklistDone}/{task.checklist.length}
          </Meta>
        )}
        {task.evidence.length > 0 && (
          <Meta icon={<Camera size={13} color={theme.ok} />} color={theme.ok}>
            {task.evidence.length}
          </Meta>
        )}
        {task.dueDate && (
          <Meta icon={<CalendarDays size={13} color={overdue ? theme.danger : theme.muted} />} color={overdue ? theme.danger : theme.muted}>
            {formatDay(task.dueDate)}
          </Meta>
        )}
        {running && (
          <Meta icon={<Timer size={13} color={theme.attention} />} color={theme.attention}>
            En marcha
          </Meta>
        )}
        <View style={{ flexDirection: "row", marginLeft: "auto" }}>
          {people.slice(0, 3).map((id, index) => (
            <View key={id} style={{ marginLeft: index ? -6 : 0, borderRadius: 14, borderWidth: 2, borderColor: theme.surface }}>
              <Avatar name={names[id]} size={24} />
            </View>
          ))}
        </View>
      </View>
    </Pressable>
  )
}

const Meta = ({ icon, color, children }: { icon: React.ReactNode; color: string; children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
    {icon}
    <Text variant="caption" color={color} style={{ fontVariant: ["tabular-nums"] }}>
      {children}
    </Text>
  </View>
)
