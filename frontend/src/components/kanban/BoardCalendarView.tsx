import React, { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import type { Task } from "../../types/Task"
import { Button, IconButton, cn } from "../ui"

interface BoardCalendarViewProps {
  tasks: Task[]
  onEditTask: (task: Task) => void
}

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

const parseDue = (iso: string) => new Date(iso.split("T")[0] + "T00:00:00")

export const BoardCalendarView: React.FC<BoardCalendarViewProps> = ({ tasks, onEditTask }) => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())

  const shift = (delta: number) => {
    const next = new Date(year, month + delta, 1)
    setYear(next.getFullYear())
    setMonth(next.getMonth())
  }

  const tasksByDay = useMemo(() => {
    const map: Record<number, Task[]> = {}
    for (const task of tasks) {
      if (!task.dueDate) continue
      const date = parseDue(task.dueDate)
      if (date.getFullYear() === year && date.getMonth() === month) (map[date.getDate()] ??= []).push(task)
    }
    return map
  }, [tasks, year, month])

  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [...Array.from({ length: firstWeekday }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)

  const isToday = (day: number) => day === today.getDate() && month === today.getMonth() && year === today.getFullYear()
  const withoutDate = tasks.filter((task) => !task.dueDate).length

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-base font-semibold first-letter:uppercase">
          {MONTHS[month]} {year}
        </h2>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setYear(today.getFullYear())
              setMonth(today.getMonth())
            }}
          >
            Hoy
          </Button>
          <IconButton label="Mes anterior" onClick={() => shift(-1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton label="Mes siguiente" onClick={() => shift(1)}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="grid grid-cols-7 border-b border-line">
          {WEEKDAYS.map((weekday) => (
            <div key={weekday} className="px-2 py-1.5 text-2xs text-muted">
              {weekday}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, index) => {
            const dayTasks = day ? (tasksByDay[day] ?? []) : []
            return (
              <div
                key={index}
                className={cn("min-h-28 border-r border-b border-line p-1.5 [&:nth-child(7n)]:border-r-0", day === null && "bg-sunken/50")}
              >
                {day !== null && (
                  <>
                    <span
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-full text-2xs tabular-nums",
                        isToday(day) ? "bg-brand font-semibold text-white dark:text-[#120c2e]" : "text-muted",
                      )}
                    >
                      {day}
                    </span>
                    <ul className="mt-1 flex flex-col gap-1">
                      {dayTasks.slice(0, 3).map((task) => {
                        const overdue = parseDue(task.dueDate!) < today && task.reviewStatus !== "approved"
                        return (
                          <li key={task._id}>
                            <button
                              onClick={() => onEditTask(task)}
                              title={task.title}
                              className={cn(
                                "w-full truncate rounded-sm border-l-2 bg-sunken px-1.5 py-0.5 text-left text-2xs hover:bg-line",
                                overdue ? "border-danger text-danger" : task.priority === "high" ? "border-brand" : "border-line-strong",
                              )}
                            >
                              {task.title}
                            </button>
                          </li>
                        )
                      })}
                      {dayTasks.length > 3 && <li className="px-1.5 text-2xs text-muted">+{dayTasks.length - 3} más</li>}
                    </ul>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-2xs text-muted">
        <span>Borde rojo: vencida</span>
        <span>Borde oscuro: prioridad alta</span>
        {withoutDate > 0 && <span className="ml-auto">{withoutDate} tareas sin fecha no aparecen aquí</span>}
      </div>
    </div>
  )
}
