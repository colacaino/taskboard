import path from "path"
import PDFDocument from "pdfkit"
import { readStoredFile, sha256 } from "./storage"

export interface ReportCapture {
  source: "camera" | "gallery" | "upload"
  takenAt?: Date
  latitude?: number
  longitude?: number
  accuracy?: number
  mocked?: boolean
}

export interface ReportFile {
  name: string
  url: string
  mimeType?: string
  size?: number
  description?: string
  uploadedBy: string
  createdAt: Date
  capture?: ReportCapture
  sha256?: string
}

export interface ReportEvent {
  at: Date
  person: string
  message: string
  action: string
}

export interface ReportTask {
  id: string
  title: string
  description?: string
  column: string
  columnColor?: string
  reviewStatus?: "none" | "pending" | "approved" | "rejected"
  assignees: string[]
  dueDate?: Date
  createdAt: Date
  checklist: { label: string; done: boolean }[]
  evidence: ReportFile[]
  comments: { author: string; text: string; at: Date }[]
  history: ReportEvent[]
  client?: { status: "pending" | "approved" | "rejected"; clientName: string; decidedBy?: string; comment?: string; decidedAt?: Date; requestedAt: Date }
  check?: { verdict: "ok" | "review" | "alert"; headline: string; findings: { level: "alert" | "warn" | "info"; message: string }[] }
}

export interface ReportData {
  boardName: string
  workspaceName?: string
  scopeLabel: string
  generatedBy: string
  generatedAt: Date
  tasks: ReportTask[]
  omitted: number
}

const C = {
  ink: "#1b1733",
  muted: "#5d5874",
  faint: "#8d89a0",
  line: "#e2dfee",
  sunken: "#f3f2f8",
  brand: "#4a2bd6",
  brandSoft: "#ece8fe",
  deep: "#1f1452",
  onDeepMuted: "#b9b0e6",
  highlight: "#ffb627",
  ok: "#0f8a5b",
  okSoft: "#dcf3e8",
  danger: "#d93a26",
  dangerSoft: "#fde6e2",
  attention: "#a86a00",
}

const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts")
const F = {
  display: "display",
  title: "title",
  body: "body",
  medium: "medium",
  semi: "semi",
}

const PAGE = { width: 595.28, height: 841.89, margin: 48 }
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2
const BOTTOM = PAGE.height - PAGE.margin - 24

const dateTime = (date: Date) =>
  date.toLocaleString("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })
const dateOnly = (date: Date) => date.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })

const REVIEW: Record<string, { label: string; color: string; soft: string }> = {
  approved: { label: "Aprobada", color: C.ok, soft: C.okSoft },
  rejected: { label: "Rechazada", color: C.danger, soft: C.dangerSoft },
  pending: { label: "En revisión", color: C.attention, soft: "#fff1d6" },
  none: { label: "Sin revisión", color: C.muted, soft: C.sunken },
}

const SOURCE: Record<ReportCapture["source"], string> = {
  camera: "Tomada con la cámara de la app",
  gallery: "Elegida de la galería del teléfono",
  upload: "Subida desde la web",
}

type Doc = PDFKit.PDFDocument

const imageKind = (content: Buffer) => {
  if (content[0] === 0xff && content[1] === 0xd8) return "jpeg"
  if (content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png"
  return null
}

const drawLogo = (doc: Doc, x: number, y: number, size: number) => {
  const s = size / 48
  doc.save()
  doc.translate(x, y).scale(s)
  doc.roundedRect(0, 0, 48, 48, 12).fill(C.brand)
  doc.rotate(-12, { origin: [24, 24] })
  doc.circle(24, 24, 15.5).lineWidth(2.6).stroke("#ffffff")
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2
    doc.circle(24 + 11.6 * Math.cos(angle), 24 + 11.6 * Math.sin(angle), 0.8).fillOpacity(0.55).fill("#ffffff")
  }
  doc.fillOpacity(1)
  doc.moveTo(17.8, 24.4).lineTo(22.2, 28.8).lineTo(30.2, 19.8).lineWidth(4).lineCap("round").lineJoin("round").stroke(C.highlight)
  doc.restore()
}

const drawStamp = (doc: Doc, x: number, y: number, status: string) => {
  const review = REVIEW[status] ?? REVIEW.none
  doc.font(F.title).fontSize(10)
  const width = doc.widthOfString(review.label) + 18
  doc.save()
  doc.rotate(status === "approved" ? -3 : status === "rejected" ? 2 : 0, { origin: [x + width / 2, y + 9] })
  if (status === "approved" || status === "rejected") {
    doc.roundedRect(x, y, width, 18, 3).lineWidth(1.6).stroke(review.color)
    doc.roundedRect(x + 2.5, y + 2.5, width - 5, 13, 2).lineWidth(0.6).stroke(review.color)
  } else {
    doc.roundedRect(x, y, width, 18, 3).fill(status === "pending" ? C.highlight : C.sunken)
  }
  doc.fillColor(status === "pending" ? "#2b1d00" : review.color).text(review.label, x, y + 4.5, { width, align: "center", lineBreak: false })
  doc.restore()
  return width
}

const ensureSpace = (doc: Doc, height: number) => {
  if (doc.y + height > BOTTOM) doc.addPage()
}

const sectionTitle = (doc: Doc, text: string) => {
  ensureSpace(doc, 40)
  doc.moveDown(0.8)
  doc.font(F.title).fontSize(12.5).fillColor(C.ink).text(text, PAGE.margin, doc.y)
  doc.moveTo(PAGE.margin, doc.y + 3).lineTo(PAGE.margin + CONTENT_WIDTH, doc.y + 3).lineWidth(0.6).stroke(C.line)
  doc.moveDown(0.6)
}

const strongColor = (color?: string) => {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return C.brand
  const n = parseInt(color.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((value) => value / 255)
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  if (delta < 0.04) return C.muted
  let hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  hue = (hue * 60 + 360) % 360
  const s = 0.62
  const l = 0.46
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = l - c / 2
  const [rr, gg, bb] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x]
  return `#${[rr, gg, bb].map((value) => Math.round((value + m) * 255).toString(16).padStart(2, "0")).join("")}`
}

const shortHash = (hash: string) => `${hash.slice(0, 16)}…${hash.slice(-8)}`

const cover = (doc: Doc, data: ReportData) => {
  doc.rect(0, 0, PAGE.width, 268).fill(C.deep)
  drawLogo(doc, PAGE.margin, 46, 30)
  doc.font(F.title).fontSize(15).fillColor("#ffffff").text("TaskBoard", PAGE.margin + 40, 53)
  doc.font(F.display).fontSize(34).fillColor("#ffffff").text("Informe de evidencias", PAGE.margin, 112, { width: CONTENT_WIDTH })
  doc.font(F.title).fontSize(17).fillColor(C.highlight).text(data.boardName, PAGE.margin, doc.y + 4, { width: CONTENT_WIDTH })
  doc
    .font(F.body)
    .fontSize(10)
    .fillColor(C.onDeepMuted)
    .text([data.workspaceName, data.scopeLabel].filter(Boolean).join("  ·  "), PAGE.margin, doc.y + 6, { width: CONTENT_WIDTH })
    .text(`Generado el ${dateTime(data.generatedAt)} por ${data.generatedBy}`, { width: CONTENT_WIDTH })

  const evidence = data.tasks.flatMap((task) => task.evidence)
  const stats: Array<[string, number, string]> = [
    ["Tareas", data.tasks.length, C.ink],
    ["Aprobadas", data.tasks.filter((task) => task.reviewStatus === "approved").length, C.ok],
    ["En revisión", data.tasks.filter((task) => task.reviewStatus === "pending").length, C.attention],
    ["Rechazadas", data.tasks.filter((task) => task.reviewStatus === "rejected").length, C.danger],
    ["Evidencias", evidence.length, C.ink],
    ["Con ubicación", evidence.filter((file) => file.capture?.latitude !== undefined).length, C.brand],
  ]
  const boxW = (CONTENT_WIDTH - 2 * 12) / 3
  stats.forEach(([label, value, color], index) => {
    const x = PAGE.margin + (index % 3) * (boxW + 12)
    const y = 296 + Math.floor(index / 3) * 70
    doc.roundedRect(x, y, boxW, 58, 8).fill(C.sunken)
    doc.font(F.display).fontSize(24).fillColor(color).text(String(value), x + 14, y + 9, { width: boxW - 28 })
    doc.font(F.medium).fontSize(9).fillColor(C.muted).text(label, x + 14, y + 39, { width: boxW - 28 })
  })

  doc.y = 450
  doc.font(F.title).fontSize(12.5).fillColor(C.ink).text("Contenido", PAGE.margin, doc.y)
  doc.moveDown(0.5)
  data.tasks.forEach((task, index) => {
    ensureSpace(doc, 22)
    const y = doc.y
    const review = REVIEW[task.reviewStatus ?? "none"] ?? REVIEW.none
    doc.font(F.medium).fontSize(9).fillColor(C.faint).text(String(index + 1).padStart(2, "0"), PAGE.margin, y + 4, { width: 22 })
    doc
      .font(F.semi)
      .fontSize(10)
      .fillColor(C.ink)
      .text(task.title, PAGE.margin + 26, y + 3, { width: 270, height: 14, ellipsis: true, lineBreak: false, goTo: `tarea-${index}` })
    doc.font(F.body).fontSize(9).fillColor(C.muted).text(task.column, PAGE.margin + 302, y + 4, { width: 100, height: 12, ellipsis: true, lineBreak: false })
    doc.font(F.medium).fontSize(9).fillColor(review.color).text(review.label, PAGE.margin + 406, y + 4, { width: 70, lineBreak: false })
    doc.font(F.body).fontSize(9).fillColor(C.muted).text(`${task.evidence.length}`, PAGE.margin + 476, y + 4, { width: CONTENT_WIDTH - 476, align: "right", lineBreak: false })
    doc.moveTo(PAGE.margin, y + 20).lineTo(PAGE.margin + CONTENT_WIDTH, y + 20).lineWidth(0.4).stroke(C.line)
    doc.y = y + 22
  })
  if (data.omitted > 0) {
    doc.moveDown(0.5)
    doc.font(F.body).fontSize(9).fillColor(C.attention).text(`Quedaron fuera ${data.omitted} tareas por el máximo de tareas por informe. Usa un rango de fechas más corto para incluirlas.`)
  }
  if (!data.tasks.length) {
    doc.moveDown(0.5)
    doc.font(F.body).fontSize(10).fillColor(C.muted).text("No hay tareas que cumplan el filtro elegido.")
  }
}

const fileCaption = (doc: Doc, file: ReportFile, x: number, y: number, width: number, hash: string | undefined, measureOnly = false) => {
  const capture = file.capture
  const lines: Array<{ text: string; font: string; color: string; size: number; link?: string }> = [
    { text: file.name, font: F.semi, color: C.ink, size: 8.5 },
    {
      text: `${SOURCE[capture?.source ?? "upload"]}, por ${file.uploadedBy}`,
      font: F.body,
      color: C.muted,
      size: 8,
    },
    { text: capture?.takenAt ? `Tomada el ${dateTime(capture.takenAt)}` : `Subida el ${dateTime(file.createdAt)}`, font: F.body, color: C.muted, size: 8 },
  ]
  if (capture?.latitude !== undefined && capture.longitude !== undefined) {
    lines.push({
      text: `Ubicación: ${capture.latitude.toFixed(5)}, ${capture.longitude.toFixed(5)}${capture.accuracy ? ` (±${Math.round(capture.accuracy)} m)` : ""}  ·  ver en el mapa`,
      font: F.medium,
      color: C.brand,
      size: 8,
      link: `https://www.google.com/maps/search/?api=1&query=${capture.latitude},${capture.longitude}`,
    })
  } else {
    lines.push({ text: "Sin ubicación registrada", font: F.body, color: C.faint, size: 8 })
  }
  if (capture?.mocked) lines.push({ text: "Atención: el teléfono informó una ubicación simulada", font: F.semi, color: C.danger, size: 8 })
  if (file.description) lines.push({ text: `Nota: ${file.description}`, font: F.body, color: C.ink, size: 8 })
  if (hash) lines.push({ text: `SHA-256 ${shortHash(hash)}`, font: F.body, color: C.faint, size: 7 })
  if (file.sha256 && hash && file.sha256 !== hash)
    lines.push({ text: "Atención: el archivo cambió desde que se subió", font: F.semi, color: C.danger, size: 8 })

  let height = 0
  for (const line of lines) {
    doc.font(line.font).fontSize(line.size)
    const h = doc.heightOfString(line.text, { width })
    if (!measureOnly) doc.fillColor(line.color).text(line.text, x, y + height, { width, link: line.link, underline: false })
    height += h + 1.5
  }
  return height
}

const IMAGE_H = 172
const GAP = 16

const taskPage = async (doc: Doc, task: ReportTask, index: number, total: number) => {
  if (index === 0 || doc.y > BOTTOM - 300) doc.addPage()
  else {
    doc.moveDown(1.2)
    doc.moveTo(PAGE.margin, doc.y).lineTo(PAGE.margin + CONTENT_WIDTH, doc.y).lineWidth(1.2).stroke(C.ink)
    doc.moveDown(1)
  }
  doc.addNamedDestination(`tarea-${index}`, "XYZ", 0, PAGE.height - doc.y + 10, null)
  doc.font(F.medium).fontSize(9).fillColor(C.faint).text(`Tarea ${index + 1} de ${total}`, PAGE.margin, doc.y)
  doc.font(F.display).fontSize(21).fillColor(C.ink).text(task.title, PAGE.margin, doc.y + 4, { width: CONTENT_WIDTH })
  doc.moveDown(0.5)

  const chipY = doc.y
  doc.font(F.semi).fontSize(9)
  const columnWidth = doc.widthOfString(task.column) + 24
  doc.roundedRect(PAGE.margin, chipY, columnWidth, 18, 9).fill(C.brandSoft)
  doc.circle(PAGE.margin + 10, chipY + 9, 3.2).fill(strongColor(task.columnColor))
  doc.fillColor("#3218a8").text(task.column, PAGE.margin + 17, chipY + 4.5, { lineBreak: false })
  drawStamp(doc, PAGE.margin + columnWidth + 10, chipY, task.reviewStatus ?? "none")
  doc.y = chipY + 30

  const done = task.checklist.filter((item) => item.done).length
  const facts: Array<[string, string]> = [
    ["Responsables", task.assignees.length ? task.assignees.join(", ") : "Sin asignar"],
    ["Creada", dateOnly(task.createdAt)],
  ]
  if (task.dueDate) facts.push(["Fecha límite", dateOnly(task.dueDate)])
  if (task.checklist.length) facts.push(["Checklist", `${done} de ${task.checklist.length} puntos completos`])
  const decision = [...task.history].reverse().find((event) => event.action === "task.review.approved" || event.action === "task.review.rejected")
  if (decision && (task.reviewStatus === "approved" || task.reviewStatus === "rejected"))
    facts.push([task.reviewStatus === "approved" ? "Aprobada por" : "Rechazada por", `${decision.person}, el ${dateTime(decision.at)}`])
  if (task.client) {
    const client = task.client
    facts.push([
      "Cliente",
      client.status === "approved"
        ? `Aprobada por ${client.decidedBy} (${client.clientName}), el ${dateTime(client.decidedAt!)}${client.comment ? `: «${client.comment}»` : ""}`
        : client.status === "rejected"
          ? `${client.decidedBy} (${client.clientName}) pidió cambios el ${dateTime(client.decidedAt!)}: «${client.comment ?? ""}»`
          : `Esperando la aprobación de ${client.clientName} desde el ${dateTime(client.requestedAt)}`,
    ])
  }
  for (const [label, value] of facts) {
    const y = doc.y
    doc.font(F.medium).fontSize(9).fillColor(C.muted).text(label, PAGE.margin, y, { width: 100 })
    doc.font(F.body).fontSize(9.5).fillColor(C.ink).text(value, PAGE.margin + 104, y, { width: CONTENT_WIDTH - 104 })
    doc.y = Math.max(doc.y, y + 13) + 3
  }
  if (task.description) {
    doc.moveDown(0.4)
    doc.font(F.body).fontSize(10).fillColor(C.ink).text(task.description, PAGE.margin, doc.y, { width: CONTENT_WIDTH })
  }

  if (task.checklist.length) {
    sectionTitle(doc, "Checklist")
    for (const item of task.checklist) {
      ensureSpace(doc, 16)
      const y = doc.y
      doc.roundedRect(PAGE.margin, y + 1, 10, 10, 2).lineWidth(1).stroke(item.done ? C.ok : C.faint)
      if (item.done) doc.moveTo(PAGE.margin + 2.5, y + 6).lineTo(PAGE.margin + 4.6, y + 8.4).lineTo(PAGE.margin + 8, y + 3.6).lineWidth(1.4).stroke(C.ok)
      doc.font(F.body).fontSize(9.5).fillColor(item.done ? C.muted : C.ink).text(item.label, PAGE.margin + 16, y, { width: CONTENT_WIDTH - 16 })
      doc.y = Math.max(doc.y, y + 13) + 2
    }
  }

  sectionTitle(doc, `Evidencia (${task.evidence.length})`)
  if (!task.evidence.length) doc.font(F.body).fontSize(9.5).fillColor(C.muted).text("Esta tarea no tiene evidencia.", PAGE.margin, doc.y)
  const cellW = (CONTENT_WIDTH - GAP) / 2
  const loaded = await Promise.all(
    task.evidence.map(async (file) => {
      const content = await readStoredFile(file.url)
      return { file, content, kind: content ? imageKind(content) : null, hash: content ? sha256(content) : file.sha256 }
    }),
  )
  const images = loaded.filter((entry) => entry.kind)
  const others = loaded.filter((entry) => !entry.kind)

  for (let i = 0; i < images.length; i += 2) {
    const row = images.slice(i, i + 2)
    const captionH = Math.max(...row.map((entry) => fileCaption(doc, entry.file, 0, 0, cellW, entry.hash, true)))
    ensureSpace(doc, IMAGE_H + captionH + 22)
    const y = doc.y
    row.forEach((entry, column) => {
      const x = PAGE.margin + column * (cellW + GAP)
      doc.roundedRect(x, y, cellW, IMAGE_H, 6).fill(C.sunken)
      try {
        doc.image(entry.content!, x + 4, y + 4, { fit: [cellW - 8, IMAGE_H - 8], align: "center", valign: "center" })
      } catch {
        doc.font(F.body).fontSize(9).fillColor(C.muted).text("No se pudo mostrar la imagen", x, y + IMAGE_H / 2 - 5, { width: cellW, align: "center" })
      }
      fileCaption(doc, entry.file, x, y + IMAGE_H + 6, cellW, entry.hash)
    })
    doc.y = y + IMAGE_H + 6 + captionH + 14
  }

  for (const entry of others) {
    const captionH = fileCaption(doc, entry.file, 0, 0, CONTENT_WIDTH - 40, entry.hash, true)
    ensureSpace(doc, captionH + 16)
    const y = doc.y
    doc.roundedRect(PAGE.margin, y, 30, 36, 4).fill(C.sunken)
    const ext = (entry.file.name.split(".").pop() || "archivo").slice(0, 4).toUpperCase()
    doc.font(F.semi).fontSize(7).fillColor(C.brand).text(ext, PAGE.margin, y + 14, { width: 30, align: "center" })
    fileCaption(doc, entry.file, PAGE.margin + 40, y, CONTENT_WIDTH - 40, entry.hash)
    if (!entry.content) doc.font(F.body).fontSize(8).fillColor(C.danger).text("El archivo ya no está disponible en el servidor.", PAGE.margin + 40, doc.y)
    doc.y = Math.max(doc.y, y + 36) + 10
  }

  if (task.check && task.evidence.length) {
    sectionTitle(doc, "Pre-revisión automática")
    const color = task.check.verdict === "ok" ? C.ok : task.check.verdict === "alert" ? C.danger : C.attention
    ensureSpace(doc, 18)
    doc.circle(PAGE.margin + 4, doc.y + 6, 3.5).fill(color)
    doc.font(F.semi).fontSize(9.5).fillColor(C.ink).text(task.check.headline, PAGE.margin + 14, doc.y, { width: CONTENT_WIDTH - 14 })
    doc.moveDown(0.3)
    for (const finding of task.check.findings) {
      ensureSpace(doc, 14)
      const dot = finding.level === "alert" ? C.danger : finding.level === "warn" ? C.attention : C.faint
      const y = doc.y
      doc.circle(PAGE.margin + 18, y + 5, 2).fill(dot)
      doc.font(F.body).fontSize(8.5).fillColor(finding.level === "info" ? C.muted : C.ink).text(finding.message, PAGE.margin + 26, y, { width: CONTENT_WIDTH - 26 })
      doc.y = Math.max(doc.y, y + 11) + 2
    }
    doc.font(F.body).fontSize(7.5).fillColor(C.faint).text("Revisión automática de huellas, ubicaciones y fechas al generar el informe. Solo informa: la decisión es de quien revisa.", PAGE.margin, doc.y + 2, { width: CONTENT_WIDTH })
  }

  if (task.comments.length) {
    sectionTitle(doc, "Comentarios")
    for (const comment of task.comments) {
      ensureSpace(doc, 34)
      doc.font(F.semi).fontSize(9).fillColor(C.ink).text(comment.author, PAGE.margin, doc.y, { continued: true }).font(F.body).fillColor(C.faint).text(`   ${dateTime(comment.at)}`)
      doc.font(F.body).fontSize(9.5).fillColor(C.ink).text(comment.text, PAGE.margin, doc.y + 1, { width: CONTENT_WIDTH })
      doc.moveDown(0.5)
    }
  }

  if (task.history.length) {
    sectionTitle(doc, "Historial")
    for (const event of task.history) {
      ensureSpace(doc, 16)
      const y = doc.y
      doc.font(F.body).fontSize(8.5).fillColor(C.faint).text(dateTime(event.at), PAGE.margin, y, { width: 120 })
      doc.font(F.semi).fontSize(8.5).fillColor(C.ink).text(event.person, PAGE.margin + 124, y, { width: 110 })
      doc.font(F.body).fontSize(8.5).fillColor(C.muted).text(event.message, PAGE.margin + 238, y, { width: CONTENT_WIDTH - 238 })
      doc.y = Math.max(doc.y, y + 11) + 3
    }
  }
}

const verificationPage = (doc: Doc) => {
  doc.addPage()
  doc.font(F.display).fontSize(18).fillColor(C.ink).text("Cómo leer y verificar este informe", PAGE.margin, PAGE.margin)
  doc.moveDown(0.8)
  const points: Array<[string, string]> = [
    [
      "Huella SHA-256",
      "Cada archivo lleva su huella SHA-256, una especie de código digital que cambia por completo si se modifica un solo píxel. Para comprobar que un archivo es el mismo que se subió, descárgalo desde TaskBoard y calcula su huella: en Windows con «certutil -hashfile archivo SHA256» y en Mac o Linux con «shasum -a 256 archivo». Si coincide con la del informe, el archivo no cambió. Si TaskBoard detecta que un archivo cambió desde que se subió, lo marca en rojo.",
    ],
    [
      "Fecha, hora y ubicación",
      "Las fotos tomadas con la app móvil guardan el momento de la captura y la ubicación que informa el teléfono, con su margen de error en metros. Si el teléfono avisa que la ubicación es simulada (por ejemplo, con una app de GPS falso), el informe lo destaca. Las fotos elegidas de la galería o subidas desde la web muestran la fecha en que se subieron.",
    ],
    [
      "Aprobaciones",
      "El estado de cada tarea es el que tenía al generar el informe. Quién aprobó o rechazó, y cuándo, sale del historial del tablero, que no se puede editar. Si alguien modifica una tarea aprobada, la aprobación se anula sola.",
    ],
  ]
  for (const [title, body] of points) {
    doc.font(F.title).fontSize(11.5).fillColor(C.ink).text(title)
    doc.moveDown(0.2)
    doc.font(F.body).fontSize(10).fillColor(C.muted).text(body, { width: CONTENT_WIDTH, lineGap: 2 })
    doc.moveDown(0.9)
  }
}

const footers = (doc: Doc, data: ReportData) => {
  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const y = PAGE.height - PAGE.margin + 6
    doc.page.margins.bottom = 0
    doc.moveTo(PAGE.margin, y - 8).lineTo(PAGE.margin + CONTENT_WIDTH, y - 8).lineWidth(0.4).stroke(C.line)
    doc.font(F.body).fontSize(8).fillColor(C.faint).text(`TaskBoard · Informe de evidencias · ${data.boardName}`, PAGE.margin, y, { width: CONTENT_WIDTH - 90, lineBreak: false, ellipsis: true })
    doc.text(`Página ${i + 1} de ${range.count}`, PAGE.margin + CONTENT_WIDTH - 90, y, { width: 90, align: "right", lineBreak: false })
  }
}

export const renderEvidenceReport = async (data: ReportData): Promise<Buffer> => {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Informe de evidencias · ${data.boardName}`,
      Author: data.generatedBy,
      Creator: "TaskBoard",
      CreationDate: data.generatedAt,
    },
  })
  doc.registerFont(F.display, path.join(FONT_DIR, "BricolageGrotesque_800ExtraBold.ttf"))
  doc.registerFont(F.title, path.join(FONT_DIR, "BricolageGrotesque_700Bold.ttf"))
  doc.registerFont(F.body, path.join(FONT_DIR, "SchibstedGrotesk_400Regular.ttf"))
  doc.registerFont(F.medium, path.join(FONT_DIR, "SchibstedGrotesk_500Medium.ttf"))
  doc.registerFont(F.semi, path.join(FONT_DIR, "SchibstedGrotesk_600SemiBold.ttf"))

  const chunks: Buffer[] = []
  doc.on("data", (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)))
    doc.on("error", reject)
  })

  cover(doc, data)
  for (const [index, task] of data.tasks.entries()) await taskPage(doc, task, index, data.tasks.length)
  verificationPage(doc)
  footers(doc, data)
  doc.end()
  return done
}
