import dotenv from "dotenv"
dotenv.config()

import crypto from "crypto"
import fs from "fs"
import path from "path"
import bcrypt from "bcryptjs"
import mongoose from "mongoose"
import { User } from "../src/models/User"
import { Workspace } from "../src/models/Workspace"
import { WorkspaceMember } from "../src/models/WorkspaceMember"
import { WorkspaceInvitation } from "../src/models/WorkspaceInvitation"
import { Board } from "../src/models/Board"
import { Task } from "../src/models/Task"
import { ChatMessage } from "../src/models/ChatMessage"
import { BoardActivity } from "../src/models/BoardActivity"
import { Notification } from "../src/models/Notification"
import { Whiteboard } from "../src/models/Whiteboard"
import { PLAN_LIMITS } from "../src/utils/planLimits"

export const DEMO_PASSWORD = "12345678"
const { EJSON } = mongoose.mongo.BSON
const backupsDir = path.join(__dirname, "..", "backups")
const uploadsDir = path.join(__dirname, "..", "uploads")

const day = 86_400_000
const daysFromNow = (n: number) => new Date(Date.now() + n * day)
const id = () => new mongoose.Types.ObjectId()

const backup = async () => {
  const db = mongoose.connection.db!
  const dump: Record<string, unknown[]> = {}
  for (const { name } of await db.listCollections().toArray()) dump[name] = await db.collection(name).find().toArray()
  fs.mkdirSync(backupsDir, { recursive: true })
  const file = path.join(backupsDir, `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  fs.writeFileSync(file, EJSON.stringify(dump, { relaxed: false }))
  const total = Object.values(dump).reduce((sum, docs) => sum + docs.length, 0)
  console.log(`Respaldo: ${total} documentos de ${Object.keys(dump).length} colecciones en ${file}`)
  return file
}

const restore = async (file: string) => {
  const db = mongoose.connection.db!
  const dump = EJSON.parse(fs.readFileSync(file, "utf8"), { relaxed: false }) as Record<string, Record<string, unknown>[]>
  for (const [name, docs] of Object.entries(dump)) {
    await db.collection(name).deleteMany({})
    if (docs.length) await db.collection(name).insertMany(docs)
  }
  console.log(`Restaurado ${file}`)
}

const wipe = async () => {
  const db = mongoose.connection.db!
  for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({})
}

const fakePdf = (title: string) => {
  fs.mkdirSync(uploadsDir, { recursive: true })
  const name = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.pdf`
  const body = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 60>>stream\nBT /F1 16 Tf 30 100 Td (${title.replace(/[()\\]/g, "")}) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`
  fs.writeFileSync(path.join(uploadsDir, name), body)
  return { url: `/uploads/${name}`, size: Buffer.byteLength(body), sha256: crypto.createHash("sha256").update(body).digest("hex") }
}

const demoPhoto = (file: string, title: string, by: mongoose.Types.ObjectId, description: string, ago: number, place?: { lat: number; lng: number; accuracy: number; mocked?: boolean }) => {
  fs.mkdirSync(uploadsDir, { recursive: true })
  const content = fs.readFileSync(path.join(__dirname, "demo-photos", file))
  const name = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}.jpg`
  fs.writeFileSync(path.join(uploadsDir, name), content)
  const takenAt = daysFromNow(-ago)
  return {
    _id: id(),
    name: `${title}.jpg`,
    url: `/uploads/${name}`,
    size: content.length,
    mimeType: "image/jpeg",
    description,
    uploadedBy: by,
    createdAt: new Date(takenAt.getTime() + 40_000),
    kind: "evidence",
    sha256: crypto.createHash("sha256").update(content).digest("hex"),
    capture: { source: "camera", takenAt, ...(place ? { latitude: place.lat, longitude: place.lng, accuracy: place.accuracy, ...(place.mocked ? { mocked: true } : {}) } : {}) },
  }
}

const OBRA = { lat: -33.43721, lng: -70.65061 }

const seed = async () => {
  const password = await bcrypt.hash(DEMO_PASSWORD, 12)
  const mkUser = (name: string, email: string, extra: Record<string, unknown> = {}) =>
    User.create({ name, email, password, isVerified: true, isActive: true, role: "member", userType: "professional", ...extra })

  const admin = await mkUser("Sofía Herrera", "admin@demo.com", { role: "superadmin", occupation: "Administración de la plataforma" })
  const owner = await mkUser("Andrea Ruiz", "duena@demo.com", { occupation: "Gerenta de proyectos", organization: "Constructora Andes" })
  const supervisor = await mkUser("Tomás Vidal", "supervisor@demo.com", { occupation: "Jefe de obra", organization: "Constructora Andes" })
  const member = await mkUser("Lucía Paredes", "miembro@demo.com", { occupation: "Arquitecta", organization: "Constructora Andes" })
  const guest = await mkUser("Martín Soto", "invitado@demo.com", { occupation: "Contratista eléctrico", organization: "Soto Electricidad" })
  const observer = await mkUser("Paula Díaz", "observadora@demo.com", { occupation: "Inspectora técnica", organization: "ITO Externa" })
  const free = await mkUser("Diego Fuentes", "gratis@demo.com", { occupation: "Diseñador freelance" })

  const ws = await Workspace.create({
    name: "Constructora Andes",
    slug: `constructora-andes-${crypto.randomBytes(3).toString("hex")}`,
    description: "Obras, marketing y ventas de la constructora",
    owner: owner._id,
    plan: "pro",
    planLimits: PLAN_LIMITS.pro,
    billingStatus: "active",
  })
  await WorkspaceMember.insertMany([
    { workspace: ws._id, user: owner._id, role: "workspace_owner" },
    { workspace: ws._id, user: supervisor._id, role: "workspace_admin" },
    { workspace: ws._id, user: member._id, role: "member" },
    { workspace: ws._id, user: guest._id, role: "guest" },
    { workspace: ws._id, user: observer._id, role: "member" },
  ])
  await WorkspaceInvitation.create({
    workspace: ws._id,
    invitedBy: owner._id,
    email: "nueva.persona@demo.com",
    token: crypto.randomBytes(24).toString("hex"),
    role: "member",
    status: "pending",
    expiresAt: daysFromNow(6),
  })

  const freeWs = await Workspace.create({
    name: "Estudio Fuentes",
    slug: `estudio-fuentes-${crypto.randomBytes(3).toString("hex")}`,
    owner: free._id,
    plan: "free",
    planLimits: PLAN_LIMITS.free,
  })
  await WorkspaceMember.create({ workspace: freeWs._id, user: free._id, role: "workspace_owner" })

  const boardPassword = await bcrypt.hash("clave123", 10)
  const col = (key: string, name: string, order: number, color: string, extra: Record<string, unknown> = {}) => ({ _id: id(), key, name, order, color, isDoneColumn: false, ...extra })

  const obra = await Board.create({
    name: "Obra Edificio Las Lilas",
    description: "Avance semanal de la obra. Las entregas necesitan foto o acta y la aprobación del jefe de obra.",
    isPersonal: false,
    boardType: "supervised",
    password: boardPassword,
    owner: owner._id,
    members: [owner._id, supervisor._id, member._id, guest._id],
    observers: [observer._id],
    supervisors: [owner._id, supervisor._id],
    columnManagers: [owner._id, supervisor._id],
    workspaceId: ws._id,
    columns: [
      col("pendiente", "Pendiente", 0, "#e2e8f0"),
      col("por-hacer", "Por hacer", 1, "#fee2e2"),
      col("en-curso", "En curso", 2, "#fef3c7"),
      col("revision", "En revisión", 3, "#e0e7ff", { requiresEvidence: true }),
      col("terminado", "Terminado", 4, "#dcfce7", { isDoneColumn: true }),
    ],
    automations: [{ trigger: "task.moved", triggerValue: "en-curso", action: "request_review", isActive: true, label: "Pedir revisión al pasar a En revisión" }],
  })

  const evidence = (title: string, by: mongoose.Types.ObjectId, description: string) => {
    const file = fakePdf(title)
    return { _id: id(), name: `${title}.pdf`, url: file.url, size: file.size, sha256: file.sha256, mimeType: "application/pdf", description, uploadedBy: by, createdAt: daysFromNow(-1), kind: "evidence" }
  }
  const comment = (text: string, author: mongoose.Types.ObjectId, ago: number) => ({ _id: id(), text, author, createdAt: daysFromNow(-ago), updatedAt: daysFromNow(-ago) })
  const check = (label: string, done: boolean) => ({ _id: id(), label, done })

  const obraTasks = await Task.insertMany([
    { title: "Cotizar ascensores", description: "Pedir tres cotizaciones y comparar plazos de entrega.", status: "pendiente", priority: "low", board: obra._id, createdBy: owner._id, order: 0, tags: ["compras"] },
    { title: "Plan de seguridad para la losa del piso 6", description: "Revisar barandas y redes antes del hormigonado.", status: "pendiente", priority: "medium", board: obra._id, createdBy: supervisor._id, order: 1, tags: ["seguridad"], dueDate: daysFromNow(9) },
    {
      title: "Instalación eléctrica, piso 4",
      description: "Canalizaciones y tableros de los departamentos 401 a 406.",
      status: "por-hacer", priority: "high", board: obra._id, createdBy: owner._id, order: 0, assignees: [guest._id], tags: ["eléctrico"], dueDate: daysFromNow(3),
      checklist: [check("Canalización", true), check("Cableado", false), check("Prueba de aislación", false)],
      comments: [comment("Martín, ¿necesitas que se libere el piso el lunes?", owner._id, 1), comment("Sí, idealmente desde las 8:00.", guest._id, 0.8)],
    },
    { title: "Pedido de cerámicas para baños", description: "Confirmar modelo con la arquitecta antes de comprar.", status: "por-hacer", priority: "medium", board: obra._id, createdBy: member._id, order: 1, assignees: [member._id], dueDate: daysFromNow(-2), tags: ["terminaciones"], comments: [comment("¿Confirmaste el modelo con el proveedor?", owner._id, 0.3)] },
    {
      title: "Hormigonado losa piso 5",
      description: "Coordinar camión mixer y bomba. Registrar probetas.",
      status: "en-curso", priority: "high", board: obra._id, createdBy: supervisor._id, order: 0, assignees: [supervisor._id, member._id], tags: ["estructura"],
      timeEstimate: 480, timeSpent: 210, responsible: supervisor._id, startedAt: new Date(Date.now() - 2 * 86_400_000),
      workSessions: [
        { user: supervisor._id, startedAt: new Date(Date.now() - 2 * 86_400_000), endedAt: new Date(Date.now() - 2 * 86_400_000 + 150 * 60_000), minutes: 150 },
        { user: member._id, startedAt: new Date(Date.now() - 86_400_000), endedAt: new Date(Date.now() - 86_400_000 + 60 * 60_000), minutes: 60 },
        { user: member._id, startedAt: new Date(Date.now() - 25 * 60_000), endedAt: null, minutes: 0 },
      ],
      checklist: [check("Moldaje revisado", true), check("Armadura aprobada por ITO", true), check("Probetas tomadas", false)],
    },
    {
      title: "Impermeabilización de terraza",
      description: "Membrana asfáltica en la terraza del piso 8, con prueba de estanqueidad de 48 h.",
      status: "revision", priority: "medium", board: obra._id, createdBy: owner._id, order: 0, assignees: [member._id], reviewStatus: "pending", tags: ["terminaciones"],
      evidence: [
        demoPhoto("terraza-estanqueidad.jpg", "Ensayo de estanqueidad, hora 48", member._id, "Lámina de agua estable a las 48 h, sin filtraciones al piso 7", 0.6, { ...OBRA, accuracy: 8 }),
        demoPhoto("terraza-traslape.jpg", "Traslape de membrana en el borde", member._id, "Traslape de 10 cm sellado con soplete", 0.62, { lat: OBRA.lat + 0.00004, lng: OBRA.lng - 0.00003, accuracy: 11 }),
      ],
      comments: [comment("Subí el acta del ensayo, quedo atenta.", member._id, 0.5)],
    },
    {
      title: "Informe de visita a obra, semana 42",
      description: "Fotos de avance y checklist de seguridad firmados.",
      status: "terminado", priority: "medium", board: obra._id, createdBy: supervisor._id, order: 0, assignees: [supervisor._id], reviewStatus: "approved", reviewedBy: owner._id,
      evidence: [
        demoPhoto("acta-visita.jpg", "Acta de visita semana 42", supervisor._id, "Acta firmada por el jefe de obra", 2.2, { ...OBRA, accuracy: 6 }),
        evidence("Informe visita semana 42", supervisor._id, "Informe en PDF para el cliente"),
      ],
      checklist: [check("Fotos", true), check("Checklist de seguridad", true)],
    },
    {
      title: "Ventanas de fachada norte",
      description: "Instalación de 24 ventanas de aluminio. El supervisor pidió corregir sellos.",
      status: "en-curso", priority: "medium", board: obra._id, createdBy: owner._id, order: 1, assignees: [guest._id], reviewStatus: "rejected", reviewedBy: supervisor._id,
      evidence: [demoPhoto("ventana-sellos.jpg", "Ventana 3, fachada norte", guest._id, "Primera entrega", 1.8, { lat: -33.4489, lng: -70.6693, accuracy: 3, mocked: true })],
      comments: [comment("Los sellos de silicona de las ventanas 3 y 7 no están parejos. Por favor corregir y volver a enviar.", supervisor._id, 1.5)],
    },
  ])

  await Task.collection.updateMany({ board: obra._id }, { $set: { createdAt: daysFromNow(-7) } })

  await Task.updateOne({ _id: obraTasks[1]._id }, { dependsOn: [obraTasks[4]._id] })
  await Task.updateOne({ _id: obraTasks[3]._id }, { dependsOn: [obraTasks[5]._id] })

  const wb = (type: string, user: mongoose.Types.ObjectId, box: [number, number, number, number], extra: Record<string, unknown> = {}) => ({
    id: crypto.randomBytes(6).toString("hex"),
    type,
    user: user.toString(),
    x: box[0],
    y: box[1],
    w: box[2],
    h: box[3],
    createdAt: daysFromNow(-1),
    ...extra,
  })
  const arrow = (user: mongoose.Types.ObjectId, from: { id: string }, to: { id: string }, stroke = "#1b1733") =>
    wb("arrow", user, [0, 0, 100, 0], { points: [0, 0, 100, 0], stroke, strokeWidth: 3, startId: from.id, endId: to.id })
  const ring = Array.from({ length: 41 }, (_, i) => [Math.round(130 + 128 * Math.cos((i / 40) * 2 * Math.PI) + (i > 36 ? 8 : 0)), Math.round(115 + 112 * Math.sin((i / 40) * 2 * Math.PI))]).flat()

  const title = wb("text", owner._id, [40, -10, 760, 52], { text: "Coordinación de obra, semana 44", fontSize: 32, stroke: "#1b1733" })
  const bomba = wb("sticky", supervisor._id, [40, 90, 200, 200], { fill: "#fff1a8", text: "Confirmar la bomba de hormigón para el jueves 7:30", fontSize: 20 })
  const probetas = wb("sticky", member._id, [40, 330, 200, 200], { fill: "#ffc9d9", text: "¿Llevamos las probetas al laboratorio el mismo día?", fontSize: 20 })
  const sellos = wb("sticky", guest._id, [270, 330, 200, 200], { fill: "#c5e4ff", text: "Rehacer sellos de ventanas 3 y 7 antes de la visita de la ITO", fontSize: 20 })
  const marca = wb("path", owner._id, [32, 325, 268, 230], { points: ring, stroke: "#ffb627", strokeWidth: 5 })
  const hormigon = wb("task", supervisor._id, [600, 100, 260, 120], { taskId: obraTasks[4]._id.toString() })
  const losa6 = wb("task", owner._id, [980, 100, 260, 120], { taskId: obraTasks[1]._id.toString() })
  const bloquea = wb("text", owner._id, [880, 62, 90, 30], { text: "bloquea", fontSize: 16, stroke: "#8d89a0" })
  const lluvia = wb("diamond", supervisor._id, [600, 330, 260, 160], { stroke: "#c27c00", fill: "#fff1c9", strokeWidth: 3, text: "¿Llueve el jueves?", fontSize: 20 })
  const viernes = wb("rect", supervisor._id, [980, 350, 260, 120], { stroke: "#d93a26", fill: "#ffe0e6", strokeWidth: 3, text: "Mover el hormigonado al viernes", fontSize: 20 })
  const si = wb("text", supervisor._id, [900, 372, 40, 30], { text: "sí", fontSize: 18, stroke: "#d93a26" })

  await Whiteboard.create({
    board: obra._id,
    items: [
      title, bomba, probetas, sellos, marca, hormigon, losa6, bloquea, lluvia, viernes, si,
      arrow(owner._id, hormigon, losa6, "#4a2bd6"),
      arrow(supervisor._id, bomba, hormigon),
      arrow(supervisor._id, hormigon, lluvia),
      arrow(supervisor._id, lluvia, viernes, "#d93a26"),
    ],
  })

  await ChatMessage.insertMany([
    { board: obra._id, user: supervisor._id, message: "Mañana llega el camión mixer a las 7:30. Necesito a dos personas en la losa.", createdAt: daysFromNow(-1) },
    { board: obra._id, user: member._id, message: "Yo voy. ¿Alguien trae el cono de Abrams?", createdAt: daysFromNow(-0.95) },
    { board: obra._id, user: supervisor._id, message: "Lo tengo en la bodega 👍", createdAt: daysFromNow(-0.9) },
    { board: obra._id, user: owner._id, message: "Recuerden subir el acta de cada ensayo como evidencia antes de pasar la tarea a revisión.", createdAt: daysFromNow(-0.2) },
  ])

  const activity = (user: mongoose.Types.ObjectId, action: string, message: string, ago: number, entityType: "task" | "board" | "file" = "task") => {
    const task = obraTasks.find((item) => message.includes(`"${item.title}"`))
    const taskId = task?._id.toString()
    return { board: obra._id, workspaceId: ws._id, user, action, entityType, message, createdAt: daysFromNow(-ago), ...(taskId ? { entityId: taskId, metadata: { taskId } } : {}) }
  }
  await BoardActivity.insertMany([
    activity(owner._id, "board.created", 'Creó el tablero "Obra Edificio Las Lilas"', 6, "board"),
    activity(supervisor._id, "task.created", 'Creó la tarea "Hormigonado losa piso 5"', 3),
    activity(member._id, "task.evidence.uploaded", 'Subió evidencia en la tarea "Impermeabilización de terraza"', 0.5, "file"),
    activity(member._id, "task.review.requested", 'Solicitó revisión de la tarea "Impermeabilización de terraza"', 0.5),
    activity(guest._id, "task.evidence.uploaded", 'Subió evidencia en la tarea "Ventanas de fachada norte"', 1.8, "file"),
    activity(guest._id, "task.review.requested", 'Solicitó revisión de la tarea "Ventanas de fachada norte"', 1.79),
    activity(supervisor._id, "task.review.rejected", 'Rechazó la tarea "Ventanas de fachada norte"', 1.5),
    activity(supervisor._id, "task.evidence.uploaded", 'Subió evidencia en la tarea "Informe de visita a obra, semana 42"', 2.2, "file"),
    activity(supervisor._id, "task.review.requested", 'Solicitó revisión de la tarea "Informe de visita a obra, semana 42"', 2.15),
    activity(owner._id, "task.review.approved", 'Aprobó la tarea "Informe de visita a obra, semana 42"', 2),
  ])

  const marketing = await Board.create({
    name: "Marketing Q4",
    description: "Campañas de venta de departamentos y presencia en ferias.",
    isPersonal: false, boardType: "team", password: boardPassword,
    owner: owner._id, members: [owner._id, member._id, supervisor._id], observers: [], supervisors: [], columnManagers: [owner._id], workspaceId: ws._id,
    columns: [col("todo", "Por hacer", 0, "#fee2e2"), col("doing", "En progreso", 1, "#fef3c7"), col("done", "Listo", 2, "#dcfce7", { isDoneColumn: true })],
  })
  await Task.insertMany([
    { title: "Sesión de fotos del piloto", description: "Departamento 302 decorado.", status: "todo", priority: "medium", board: marketing._id, createdBy: owner._id, order: 0, assignees: [member._id], dueDate: daysFromNow(5), tags: ["contenido"] },
    { title: "Stand para la feria inmobiliaria", description: "", status: "doing", priority: "high", board: marketing._id, createdBy: owner._id, order: 0, assignees: [owner._id], dueDate: daysFromNow(12), checklist: [check("Diseño", true), check("Impresión", false)] },
    { title: "Campaña en redes: Las Lilas", description: "Tres piezas por semana durante noviembre.", status: "doing", priority: "medium", board: marketing._id, createdBy: member._id, order: 1, assignees: [member._id], tags: ["redes"] },
    { title: "Brochure digital", description: "Versión final enviada a ventas.", status: "done", priority: "low", board: marketing._id, createdBy: owner._id, order: 0, tags: ["contenido"] },
  ])

  const ventas = await Board.create({
    name: "Pipeline comercial",
    description: "Oportunidades de clientes corporativos.",
    isPersonal: false, boardType: "team", password: boardPassword,
    owner: owner._id, members: [owner._id, supervisor._id], observers: [], supervisors: [], columnManagers: [owner._id], workspaceId: ws._id,
    columns: [
      col("leads", "Leads", 0, "#f3e8ff"), col("contacted", "Contactados", 1, "#dbeafe"), col("proposal", "Propuesta enviada", 2, "#fef3c7"),
      col("closed", "Cierre ganado", 3, "#dcfce7", { isDoneColumn: true }),
    ],
  })
  await Task.insertMany([
    { title: "Inmobiliaria Pacífico", description: "Interesados en 12 unidades.", status: "proposal", priority: "high", board: ventas._id, createdBy: owner._id, order: 0, assignees: [owner._id], dueDate: daysFromNow(2) },
    { title: "Fondo de inversión Sur", description: "", status: "contacted", priority: "medium", board: ventas._id, createdBy: supervisor._id, order: 0, assignees: [supervisor._id] },
    { title: "Cooperativa docente", description: "Llegó por la feria del año pasado.", status: "leads", priority: "low", board: ventas._id, createdBy: owner._id, order: 0 },
  ])

  const personal = await Board.create({
    name: "Mis pendientes", isPersonal: true, boardType: "personal",
    owner: owner._id, members: [owner._id], observers: [], supervisors: [], columnManagers: [owner._id],
    columns: [col("todo", "Por hacer", 0, "#fee2e2"), col("doing", "En progreso", 1, "#fef3c7"), col("done", "Listo", 2, "#dcfce7", { isDoneColumn: true })],
  })
  await Task.insertMany([
    { title: "Renovar seguro de la obra", description: "", status: "todo", priority: "high", board: personal._id, createdBy: owner._id, order: 0, dueDate: daysFromNow(1) },
    { title: "Preparar reunión de directorio", description: "", status: "doing", priority: "medium", board: personal._id, createdBy: owner._id, order: 0 },
  ])

  for (const [index, name] of ["Clientes 2026", "Rediseño web", "Ferias y eventos"].entries()) {
    const board = await Board.create({
      name, isPersonal: false, boardType: "team", password: boardPassword,
      owner: free._id, members: [free._id], observers: [], supervisors: [], columnManagers: [free._id], workspaceId: freeWs._id,
      columns: [col("todo", "Por hacer", 0, "#fee2e2"), col("doing", "En progreso", 1, "#fef3c7"), col("done", "Listo", 2, "#dcfce7", { isDoneColumn: true })],
    })
    await Task.create({ title: index === 0 ? "Propuesta para Café Altura" : index === 1 ? "Nueva página de inicio" : "Stand Expo Diseño", description: "", status: "todo", priority: "medium", board: board._id, createdBy: free._id })
  }

  await Notification.insertMany([
    { user: member._id, sentBy: supervisor._id, title: "Tarea aprobada", message: 'Tu tarea "Informe de visita a obra, semana 42" fue aprobada.', kind: "success", entityType: "task", entityId: obraTasks[6]._id },
    { user: member._id, sentBy: member._id, title: "Nuevo comentario", message: 'Andrea Ruiz comentó en "Pedido de cerámicas para baños": ¿confirmaste el modelo?', kind: "info", entityType: "task", entityId: obraTasks[3]._id },
    { user: guest._id, sentBy: supervisor._id, title: "Tarea rechazada", message: 'Revisa los comentarios de "Ventanas de fachada norte".', kind: "warning", entityType: "task", entityId: obraTasks[7]._id },
    { user: supervisor._id, sentBy: member._id, title: "Revisión pendiente", message: 'Lucía pidió revisión de "Impermeabilización de terraza".', kind: "info", entityType: "task", entityId: obraTasks[5]._id },
    { user: owner._id, sentBy: admin._id, title: "Bienvenida a TaskBoard", message: "Tu workspace está en el plan Pro.", kind: "admin" },
  ])
}

const main = async () => {
  if (process.env.NODE_ENV === "production") throw new Error("seed-demo no se ejecuta en producción")
  await mongoose.connect(process.env.MONGODB_URI as string)
  try {
    if (process.argv[2] === "--restore") {
      if (!process.argv[3]) throw new Error("Indica el archivo de respaldo")
      await restore(process.argv[3])
      return
    }
    await backup()
    await wipe()
    await seed()
    console.log("Datos demo creados.")
  } finally {
    await mongoose.disconnect()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
