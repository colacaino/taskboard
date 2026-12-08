import { Alert, Modal, Pressable, View } from "react-native"
import { Check, FileCheck2 } from "lucide-react-native"
import { Text } from "./ui"
import { moveBlocker } from "@/lib/useBoard"
import { radius, strongColumn, useTheme } from "@/lib/theme"
import { columnNeedsEvidence } from "@/lib/taskState"
import type { Board, BoardColumn, Task } from "@/lib/types"

export const MoveSheet = ({
  task,
  columns,
  tasks,
  board,
  onClose,
  onMove,
}: {
  task: Task | null
  board?: Board
  columns: BoardColumn[]
  tasks: Task[]
  onClose: () => void
  onMove: (task: Task, column: BoardColumn) => void
}) => {
  const theme = useTheme()
  return (
    <Modal visible={Boolean(task)} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(17,12,36,0.45)" }} onPress={onClose} accessibilityLabel="Cerrar" />
      {task && (
        <View style={{ backgroundColor: theme.canvas, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12 }}>
          <Text variant="caption" color={theme.muted}>
            Mover tarea
          </Text>
          <Text variant="heading" numberOfLines={2}>
            {task.title}
          </Text>
          <View style={{ gap: 8, marginTop: 4 }}>
            {columns.map((column) => {
              const current = column.key === task.status
              const blocker = current ? null : moveBlocker(task, column, tasks, columns, board)
              return (
                <Pressable
                  key={column.key}
                  accessibilityRole="button"
                  accessibilityLabel={blocker ? `${column.name}. ${blocker}` : current ? `${column.name}, columna actual` : `Mover a ${column.name}`}
                  disabled={current}
                  onPress={() => (blocker ? Alert.alert("No se puede mover", blocker) : onMove(task, column))}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    padding: 14,
                    borderRadius: radius.md,
                    backgroundColor: current ? theme.brandSoft : theme.surface,
                    borderWidth: 1,
                    borderColor: current ? theme.brand : theme.line,
                    opacity: blocker ? 0.55 : pressed ? 0.8 : 1,
                  })}
                >
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: strongColumn(column.color) }} />
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{column.name}</Text>
                    {blocker && (
                      <Text variant="caption" color={theme.muted}>
                        {blocker}
                      </Text>
                    )}
                  </View>
                  {current ? <Check size={18} color={theme.brand} /> : columnNeedsEvidence(board, column) ? <FileCheck2 size={16} color={theme.brandInk} /> : null}
                </Pressable>
              )
            })}
          </View>
        </View>
      )}
    </Modal>
  )
}
