const DAY = 86_400_000

export interface LocalTask {
  ref: string
  title: string
  column: string
  done: boolean
  requiresEvidence: boolean
  assignees: string[]
  dueDate?: Date
  reviewStatus?: string
  evidence: number
  waitingFor: string[]
  updatedAt: Date
}

export interface LocalEvent {
  at: Date
  action: string
  message: string
}

const daysSince = (date: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY))
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)
const quote = (title: string) => `«${title.length > 60 ? `${title.slice(0, 57)}…` : title}»`
const list = (titles: string[], max = 3) => {
  const shown = titles.slice(0, max).map(quote)
  const rest = titles.length - shown.length
  return rest > 0 ? `${shown.join(", ")} y ${plural(rest, "más", "más")}` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} y ${shown[shown.length - 1]}` : shown[0] ?? ""
}
const titleIn = (message: string) => message.match(/"([^"]+)"/)?.[1]

export const localSummary = (boardName: string, tasks: LocalTask[], events: LocalEvent[], now = new Date()) => {
  const open = tasks.filter((task) => !task.done)
  const done = tasks.filter((task) => task.done)
  const risks: Array<{ title: string; detail: string; taskRefs: string[]; weight: number }> = []
  const steps: string[] = []

  const overdue = open.filter((task) => task.dueDate && task.dueDate.getTime() < now.getTime() - DAY / 2).sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
  if (overdue.length) {
    const worst = overdue[0]
    risks.push({
      title: overdue.length === 1 ? "Una tarea atrasada" : `${overdue.length} tareas atrasadas`,
      detail: `${list(overdue.map((task) => task.title))}. La más atrasada venció hace ${plural(daysSince(worst.dueDate!, now), "día", "días")}.`,
      taskRefs: overdue.map((task) => task.ref),
      weight: 100 + overdue.length,
    })
    steps.push(overdue.length === 1 ? `Reprogramar o reforzar ${quote(worst.title)}, que está atrasada.` : "Revisar fechas y responsables de las tareas atrasadas.")
  }

  const pending = open.filter((task) => task.reviewStatus === "pending").sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
  const waitingLong = pending.filter((task) => daysSince(task.updatedAt, now) >= 2)
  if (pending.length) {
    const oldest = pending[0]
    risks.push({
      title: pending.length === 1 ? "Una revisión esperando" : `${pending.length} revisiones esperando`,
      detail: `${list(pending.map((task) => task.title))} ${pending.length === 1 ? "espera" : "esperan"} el visto bueno${waitingLong.length ? `; la más antigua, hace ${plural(daysSince(oldest.updatedAt, now), "día", "días")}` : ""}.`,
      taskRefs: pending.map((task) => task.ref),
      weight: waitingLong.length ? 90 : 60,
    })
    steps.push(`Que un supervisor revise ${quote(oldest.title)}${pending.length > 1 ? ` y ${plural(pending.length - 1, "revisión más", "revisiones más")}` : ""}.`)
  }

  const rejected = open.filter((task) => task.reviewStatus === "rejected")
  if (rejected.length) {
    risks.push({
      title: rejected.length === 1 ? "Una tarea rechazada por corregir" : `${rejected.length} tareas rechazadas por corregir`,
      detail: `${list(rejected.map((task) => task.title))}: revisa los comentarios del supervisor, corrige y vuelve a pedir revisión.`,
      taskRefs: rejected.map((task) => task.ref),
      weight: 80,
    })
    steps.push(`Corregir y volver a enviar ${quote(rejected[0].title)}.`)
  }

  const blocked = open.filter((task) => task.waitingFor.length)
  if (blocked.length) {
    const counts = new Map<string, number>()
    blocked.forEach((task) => task.waitingFor.forEach((ref) => counts.set(ref, (counts.get(ref) ?? 0) + 1)))
    const [keyRef, keyCount] = [...counts].sort((a, b) => b[1] - a[1])[0]
    const key = tasks.find((task) => task.ref === keyRef)
    const sameKey = blocked.every((task) => task.waitingFor.length === 1 && task.waitingFor[0] === keyRef)
    risks.push({
      title: blocked.length === 1 ? "Una tarea bloqueada" : `${blocked.length} tareas bloqueadas`,
      detail: sameKey
        ? `${list(blocked.map((task) => task.title))} no ${blocked.length === 1 ? "puede" : "pueden"} terminar hasta que avance${key ? ` ${quote(key.title)}` : " otra tarea"}.`
        : `${list(blocked.map((task) => task.title))} esperan a otras tareas que aún no terminan; la que más frena es ${key ? quote(key.title) : "una tarea previa"}.`,
      taskRefs: [...blocked.map((task) => task.ref), ...(key ? [key.ref] : [])],
      weight: 70,
    })
    if (key) steps.push(`Priorizar ${quote(key.title)}: tiene esperando a ${plural(keyCount, "tarea", "tareas")}.`)
  }

  const missingEvidence = open.filter((task) => task.requiresEvidence && !task.evidence)
  if (missingEvidence.length) {
    risks.push({
      title: "Sin evidencia en una columna que la pide",
      detail: `${list(missingEvidence.map((task) => task.title))} ${missingEvidence.length === 1 ? "está" : "están"} en una columna que exige evidencia y aún no ${missingEvidence.length === 1 ? "tiene" : "tienen"} archivos.`,
      taskRefs: missingEvidence.map((task) => task.ref),
      weight: 65,
    })
    steps.push(`Subir la evidencia de ${quote(missingEvidence[0].title)}.`)
  }

  const unassigned = open.filter((task) => !task.assignees.length)
  if (unassigned.length >= 2 || (unassigned.length === 1 && open.length <= 5)) {
    risks.push({
      title: unassigned.length === 1 ? "Una tarea sin responsable" : `${unassigned.length} tareas sin responsable`,
      detail: `${list(unassigned.map((task) => task.title))}. Sin responsable, es fácil que nadie las tome.`,
      taskRefs: unassigned.map((task) => task.ref),
      weight: 40 + unassigned.length,
    })
    steps.push(unassigned.length === 1 ? `Asignar responsable a ${quote(unassigned[0].title)}.` : `Asignar responsable a las ${unassigned.length} tareas que no tienen.`)
  }

  const stale = open.filter((task) => daysSince(task.updatedAt, now) >= 7 && task.reviewStatus !== "pending")
  if (stale.length) {
    risks.push({
      title: stale.length === 1 ? "Una tarea detenida" : `${stale.length} tareas detenidas`,
      detail: `${list(stale.map((task) => task.title))} no ${stale.length === 1 ? "tiene" : "tienen"} cambios hace más de una semana.`,
      taskRefs: stale.map((task) => task.ref),
      weight: 30,
    })
  }

  const load = new Map<string, number>()
  open.forEach((task) => task.assignees.forEach((name) => load.set(name, (load.get(name) ?? 0) + 1)))
  if (load.size >= 2) {
    const sorted = [...load].sort((a, b) => b[1] - a[1])
    const [top, topCount] = sorted[0]
    const [low, lowCount] = sorted[sorted.length - 1]
    if (topCount >= 5 && topCount >= 2 * Math.max(1, lowCount)) {
      risks.push({
        title: "Carga desigual en el equipo",
        detail: `${top} tiene ${plural(topCount, "tarea abierta", "tareas abiertas")} y ${low}, ${lowCount}. Repartir puede acelerar el tablero.`,
        taskRefs: [],
        weight: 35,
      })
    }
  }

  const week = events.filter((event) => now.getTime() - event.at.getTime() <= 7 * DAY)
  const approved = [...new Set(week.filter((event) => event.action === "task.review.approved").map((event) => titleIn(event.message)).filter(Boolean) as string[])]
  const created = week.filter((event) => event.action === "task.created").length
  const evidence = week.filter((event) => event.action === "task.evidence.uploaded").length
  const moved = week.filter((event) => event.action === "task.moved").length

  const highlights = [
    ...approved.slice(0, 3).map((title) => `Se aprobó ${quote(title)}.`),
    ...(evidence ? [`Se ${evidence === 1 ? "subió 1 evidencia" : `subieron ${evidence} evidencias`} esta semana.`] : []),
    ...(created ? [`Se ${created === 1 ? "creó 1 tarea nueva" : `crearon ${created} tareas nuevas`}.`] : []),
    ...(moved ? [`Hubo ${plural(moved, "movimiento", "movimientos")} entre columnas.`] : []),
  ].slice(0, 4)

  risks.sort((a, b) => b.weight - a.weight)
  const top = risks.slice(0, 5)
  const pct = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0

  const headline = !tasks.length
    ? `"${boardName}" todavía no tiene tareas.`
    : !top.length
      ? "El tablero va al día: no hay atrasos, bloqueos ni revisiones pendientes."
      : top.length === 1
        ? `Un tema pide atención: ${top[0].title.toLowerCase()}.`
        : `${top.length} temas piden atención; el más urgente: ${top[0].title.toLowerCase()}.`

  const progress = tasks.length
    ? `${done.length} de ${tasks.length} ${tasks.length === 1 ? "tarea está terminada" : "tareas están terminadas"} (${pct} %). ${
        week.length ? `En los últimos 7 días hubo ${plural(week.length, "acción", "acciones")} en el tablero.` : "No hubo actividad en los últimos 7 días."
      }`
    : "Crea las primeras tareas para empezar a ver el avance."

  if (!steps.length) steps.push(open.length ? "Seguir con las tareas en curso: no hay nada trabado." : "Agregar las próximas tareas del equipo.")

  return {
    headline,
    progress,
    highlights,
    risks: top.map(({ title, detail, taskRefs }) => ({ title, detail, taskRefs })),
    nextSteps: steps.slice(0, 4),
  }
}

export interface LocalNote {
  ref: string
  kind: "sticky" | "text" | "rect" | "ellipse" | "diamond"
  text: string
  fontSize?: number
}

const BULLET = /^\s*(?:[-•*·–]|\d+[.)])\s+/
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

const clip = (text: string, max: number) => {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : max).trim()}…`
}

const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text)

export const localWhiteboardTasks = (notes: LocalNote[], arrows: Array<[string, string]>, existingTitles: string[]) => {
  const existing = existingTitles.map(normalize).filter((title) => title.length >= 3)
  const alreadyTask = (key: string) => existing.some((title) => title === key || (key.length >= 8 && (title.includes(key) || key.includes(title))))
  const tasks: Array<{ title: string; description: string; checklist: string[]; sourceRefs: string[]; dependsOn: number[] }> = []
  const indexByRef = new Map<string, number>()
  let skipped = 0

  for (const note of notes) {
    const lines = note.text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
    if (!lines.length) continue
    if (note.kind === "text" && ((note.fontSize ?? 20) >= 28 || (lines.length === 1 && lines[0].split(/\s+/).length <= 2))) {
      skipped += 1
      continue
    }
    let title = lines[0].replace(BULLET, "").replace(/[:.]+$/, "").trim()
    if (title.endsWith("?")) title = `${note.kind === "diamond" ? "Decidir" : "Resolver"}: ${title.replace(/^¿/, "").replace(/\?$/, "")}`
    title = capitalize(clip(title, 120))
    const key = normalize(title)
    if (key.length < 3 || alreadyTask(key) || tasks.some((task) => normalize(task.title) === key)) {
      skipped += 1
      continue
    }
    const rest = lines.slice(1)
    indexByRef.set(note.ref, tasks.length)
    tasks.push({
      title,
      description: clip(rest.filter((line) => !BULLET.test(line)).join(" "), 600),
      checklist: rest.filter((line) => BULLET.test(line)).map((line) => clip(line.replace(BULLET, ""), 200)).slice(0, 15),
      sourceRefs: [note.ref],
      dependsOn: [],
    })
    if (tasks.length >= 12) break
  }

  for (const [from, to] of arrows) {
    const before = indexByRef.get(from)
    const after = indexByRef.get(to)
    if (before === undefined || after === undefined || before === after) continue
    if (!tasks[after].dependsOn.includes(before)) tasks[after].dependsOn.push(before)
  }

  const note = skipped ? `Se omitieron ${plural(skipped, "elemento", "elementos")}: títulos de la pizarra o tareas que ya existen.` : ""
  return { tasks, note }
}
