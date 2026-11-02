import type { WhiteboardItem, WhiteboardItemType } from "../../types/Board"

export type Point = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`
export const round = (n: number) => Math.round(n * 10) / 10

export const CONNECTABLE: WhiteboardItemType[] = ["rect", "ellipse", "diamond", "sticky", "text", "image", "task"]
export const isLine = (item: Pick<WhiteboardItem, "type">) => item.type === "line" || item.type === "arrow"
export const isResizable = (item: Pick<WhiteboardItem, "type">) => !isLine(item)
export const hasText = (item: Pick<WhiteboardItem, "type">) => ["rect", "ellipse", "diamond", "sticky", "text"].includes(item.type)

export const center = (box: Box): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 })

export const unionBox = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const box of boxes) {
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.w)
    maxY = Math.max(maxY, box.y + box.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export const boxesTouch = (a: Box, b: Box) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y

export const boxFromPoints = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })

export const anchorOn = (target: WhiteboardItem, toward: Point, gap = 6): Point => {
  const c = center(target)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  if (!dx && !dy) return c
  const hw = target.w / 2 + gap
  const hh = target.h / 2 + gap
  let t: number
  if (target.type === "ellipse") t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh))
  else if (target.type === "diamond") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity)
  return { x: c.x + dx * Math.min(t, 1), y: c.y + dy * Math.min(t, 1) }
}

export const lineEnds = (item: WhiteboardItem, byId: Map<string, WhiteboardItem>): [Point, Point] => {
  const p = item.points ?? [0, 0, 0, 0]
  let a: Point = { x: item.x + p[0], y: item.y + p[1] }
  let b: Point = { x: item.x + p[2], y: item.y + p[3] }
  const start = item.startId ? byId.get(item.startId) : undefined
  const end = item.endId ? byId.get(item.endId) : undefined
  if (start && end) {
    a = anchorOn(start, center(end))
    b = anchorOn(end, center(start))
  } else if (start) a = anchorOn(start, b)
  else if (end) b = anchorOn(end, a)
  return [a, b]
}

export const lineFromEnds = (a: Point, b: Point) => {
  const box = boxFromPoints(a, b)
  return { x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h), points: [round(a.x - box.x), round(a.y - box.y), round(b.x - box.x), round(b.y - box.y)] }
}

export const itemBox = (item: WhiteboardItem, byId: Map<string, WhiteboardItem>): Box => {
  if (isLine(item)) {
    const [a, b] = lineEnds(item, byId)
    return boxFromPoints(a, b)
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h }
}

export const smoothPath = (points: number[], ox = 0, oy = 0) => {
  if (points.length < 2) return ""
  const x = (i: number) => round(points[i] + ox)
  const y = (i: number) => round(points[i + 1] + oy)
  if (points.length <= 4) return `M${x(0)} ${y(0)}L${x(points.length - 2)} ${y(points.length - 2)}`
  let d = `M${x(0)} ${y(0)}`
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = round((points[i] + points[i + 2]) / 2 + ox)
    const my = round((points[i + 1] + points[i + 3]) / 2 + oy)
    d += `Q${x(i)} ${y(i)} ${mx} ${my}`
  }
  return `${d}L${x(points.length - 2)} ${y(points.length - 2)}`
}

export const simplify = (points: number[], tolerance: number): number[] => {
  const count = points.length / 2
  if (count <= 2) return points
  const keep = new Uint8Array(count)
  keep[0] = 1
  keep[count - 1] = 1
  const stack: Array<[number, number]> = [[0, count - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const ax = points[first * 2]
    const ay = points[first * 2 + 1]
    const bx = points[last * 2]
    const by = points[last * 2 + 1]
    const len = Math.hypot(bx - ax, by - ay)
    let maxDist = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const px = points[i * 2]
      const py = points[i * 2 + 1]
      const dist = len ? Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / len : Math.hypot(px - ax, py - ay)
      if (dist > maxDist) {
        maxDist = dist
        index = i
      }
    }
    if (maxDist > tolerance && index > 0) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  const out: number[] = []
  for (let i = 0; i < count; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1])
  return out
}

export const pathFromAbsolute = (absolute: number[], zoom: number) => {
  let points = simplify(absolute, 0.6 / zoom)
  for (let tolerance = 1.2 / zoom; points.length > 2000; tolerance *= 1.6) points = simplify(absolute, tolerance)
  if (points.length === 2) points = [points[0], points[1], points[0], points[1]]
  const xs = points.filter((_, i) => i % 2 === 0)
  const ys = points.filter((_, i) => i % 2 === 1)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    x: round(x),
    y: round(y),
    w: round(Math.max(...xs) - x),
    h: round(Math.max(...ys) - y),
    points: points.map((n, i) => round(n - (i % 2 === 0 ? x : y))),
  }
}

export const arrowHead = (from: Point, tip: Point, strokeWidth: number) => {
  const size = 9 + strokeWidth * 2.2
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x)
  const spread = Math.PI / 7
  const left = { x: tip.x - size * Math.cos(angle - spread), y: tip.y - size * Math.sin(angle - spread) }
  const right = { x: tip.x - size * Math.cos(angle + spread), y: tip.y - size * Math.sin(angle + spread) }
  return `${round(tip.x)},${round(tip.y)} ${round(left.x)},${round(left.y)} ${round(right.x)},${round(right.y)}`
}

export const diamondPoints = (box: Box) =>
  `${box.x + box.w / 2},${box.y} ${box.x + box.w},${box.y + box.h / 2} ${box.x + box.w / 2},${box.y + box.h} ${box.x},${box.y + box.h / 2}`
