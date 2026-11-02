import type { WhiteboardItem } from "../../types/Board"
import { getFileUrl } from "../../services/authAPI"
import { arrowHead, itemBox, lineEnds, unionBox, type Box } from "./geometry"
import { inkOn } from "./palette"
import type { TaskCardInfo } from "./ItemView"

const FONT = '"Schibsted Grotesk", system-ui, sans-serif'
const PADDING = 48
const MAX_SIDE = 8000

const wrap = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
  const lines: string[] = []
  for (const paragraph of text.split("\n")) {
    let line = ""
    for (const word of paragraph.split(/(\s+)/)) {
      const next = line + word
      if (ctx.measureText(next).width > width && line.trim()) {
        lines.push(line.trimEnd())
        line = word.trimStart()
      } else line = next
    }
    lines.push(line)
  }
  return lines
}

const drawText = (ctx: CanvasRenderingContext2D, text: string, box: Box, size: number, color: string, align: "center" | "left", weight = 400) => {
  if (!text) return
  const pad = align === "left" ? 2 : Math.min(16, box.w * 0.08)
  let font = size
  let lines: string[] = []
  for (; font >= 10; font -= 1) {
    ctx.font = `${weight} ${font}px ${FONT}`
    lines = wrap(ctx, text, box.w - pad * 2)
    if (align === "left" || lines.length * font * 1.25 <= box.h - pad * 2) break
  }
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = "top"
  const lineHeight = font * 1.25
  const total = lines.length * lineHeight
  const top = align === "center" ? box.y + (box.h - total) / 2 : box.y + pad
  const x = align === "center" ? box.x + box.w / 2 : box.x + pad
  lines.forEach((line, i) => ctx.fillText(line, x, top + i * lineHeight))
}

const loadImage = async (src: string) => {
  const response = await fetch(getFileUrl(src))
  return createImageBitmap(await response.blob())
}

const roundRect = (ctx: CanvasRenderingContext2D, box: Box, radius: number) => {
  ctx.beginPath()
  ctx.roundRect(box.x, box.y, box.w, box.h, radius)
}

export const exportWhiteboardPng = async (items: WhiteboardItem[], tasks: Map<string, TaskCardInfo>): Promise<Blob | null> => {
  const byId = new Map(items.map((item) => [item.id, item]))
  const bounds = unionBox(items.map((item) => itemBox(item, byId)))
  if (!bounds) return null
  const width = bounds.w + PADDING * 2
  const height = bounds.h + PADDING * 2
  const scale = Math.min(2, MAX_SIDE / width, MAX_SIDE / height)

  const canvas = document.createElement("canvas")
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.scale(scale, scale)
  ctx.fillStyle = "#fbfaff"
  ctx.fillRect(0, 0, width, height)
  ctx.translate(PADDING - bounds.x, PADDING - bounds.y)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  const images = new Map<string, ImageBitmap | null>()
  await Promise.all(
    items
      .filter((item) => item.type === "image" && item.src)
      .map(async (item) => images.set(item.id, await loadImage(item.src!).catch(() => null))),
  )

  for (const item of items) {
    ctx.save()
    const box: Box = { x: item.x, y: item.y, w: item.w, h: item.h }
    switch (item.type) {
      case "path": {
        const p = item.points ?? []
        ctx.strokeStyle = item.stroke ?? "#1b1733"
        ctx.lineWidth = item.strokeWidth ?? 3
        ctx.globalAlpha = (item.strokeWidth ?? 0) >= 16 ? 0.55 : 1
        ctx.beginPath()
        ctx.moveTo(item.x + p[0], item.y + p[1])
        for (let i = 2; i < p.length - 2; i += 2) {
          ctx.quadraticCurveTo(item.x + p[i], item.y + p[i + 1], item.x + (p[i] + p[i + 2]) / 2, item.y + (p[i + 1] + p[i + 3]) / 2)
        }
        ctx.lineTo(item.x + p[p.length - 2], item.y + p[p.length - 1])
        ctx.stroke()
        break
      }
      case "line":
      case "arrow": {
        const [a, b] = lineEnds(item, byId)
        const sw = item.strokeWidth ?? 3
        ctx.strokeStyle = item.stroke ?? "#1b1733"
        ctx.fillStyle = item.stroke ?? "#1b1733"
        ctx.lineWidth = sw
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const cut = item.type === "arrow" ? Math.min(len, 6 + sw * 1.6) : 0
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x - ((b.x - a.x) / len) * cut, b.y - ((b.y - a.y) / len) * cut)
        ctx.stroke()
        if (item.type === "arrow") {
          const [tip, left, right] = arrowHead(a, b, sw).split(" ").map((pair) => pair.split(",").map(Number))
          ctx.beginPath()
          ctx.moveTo(tip[0], tip[1])
          ctx.lineTo(left[0], left[1])
          ctx.lineTo(right[0], right[1])
          ctx.closePath()
          ctx.fill()
        }
        break
      }
      case "rect":
      case "ellipse":
      case "diamond": {
        ctx.beginPath()
        if (item.type === "rect") ctx.roundRect(box.x, box.y, box.w, box.h, Math.min(8, box.w / 6, box.h / 6))
        if (item.type === "ellipse") ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2)
        if (item.type === "diamond") {
          ctx.moveTo(box.x + box.w / 2, box.y)
          ctx.lineTo(box.x + box.w, box.y + box.h / 2)
          ctx.lineTo(box.x + box.w / 2, box.y + box.h)
          ctx.lineTo(box.x, box.y + box.h / 2)
          ctx.closePath()
        }
        if (item.fill && item.fill !== "transparent") {
          ctx.fillStyle = item.fill
          ctx.fill()
        }
        ctx.strokeStyle = item.stroke ?? "#1b1733"
        ctx.lineWidth = item.strokeWidth ?? 3
        ctx.stroke()
        const inset = item.type === "diamond" ? 0.22 : item.type === "ellipse" ? 0.14 : 0
        drawText(ctx, item.text ?? "", { x: box.x + box.w * inset, y: box.y + box.h * inset, w: box.w * (1 - inset * 2), h: box.h * (1 - inset * 2) }, item.fontSize ?? 18, inkOn(item.fill), "center")
        break
      }
      case "sticky":
        ctx.shadowColor = "rgba(31, 20, 82, 0.22)"
        ctx.shadowBlur = 10
        ctx.shadowOffsetY = 4
        ctx.fillStyle = item.fill ?? "#fff1a8"
        roundRect(ctx, box, 3)
        ctx.fill()
        ctx.shadowColor = "transparent"
        drawText(ctx, item.text ?? "", box, item.fontSize ?? 20, "#1b1733", "center", 500)
        break
      case "text":
        drawText(ctx, item.text ?? "", box, item.fontSize ?? 20, item.stroke ?? "#1b1733", "left")
        break
      case "image": {
        const bitmap = images.get(item.id)
        if (bitmap) ctx.drawImage(bitmap, box.x, box.y, box.w, box.h)
        else {
          ctx.fillStyle = "#f1eff7"
          ctx.fillRect(box.x, box.y, box.w, box.h)
        }
        break
      }
      case "task": {
        const task = item.taskId ? tasks.get(item.taskId) : undefined
        ctx.shadowColor = "rgba(31, 20, 82, 0.2)"
        ctx.shadowBlur = 12
        ctx.shadowOffsetY = 4
        ctx.fillStyle = "#ffffff"
        roundRect(ctx, box, 10)
        ctx.fill()
        ctx.shadowColor = "transparent"
        ctx.fillStyle = task?.columnColor || "#4a2bd6"
        ctx.fillRect(box.x, box.y + 4, 6, box.h - 8)
        ctx.font = `500 11px ${FONT}`
        ctx.fillStyle = "#3b22b0"
        ctx.textBaseline = "top"
        ctx.fillText(task?.column ?? "", box.x + 18, box.y + 14)
        drawText(ctx, task?.title ?? "Tarea eliminada", { x: box.x + 16, y: box.y + 34, w: box.w - 28, h: box.h - 44 }, 15, "#1b1733", "left", 600)
        break
      }
    }
    ctx.restore()
  }

  for (const bitmap of images.values()) bitmap?.close()
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"))
}
