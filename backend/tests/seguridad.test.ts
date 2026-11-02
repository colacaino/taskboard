import { afterEach, describe, expect, it } from "vitest"
import type { Request } from "express"
import { Board } from "../src/models/Board"
import { isDevelopmentEnv, productionConfigProblems } from "../src/utils/env"
import { authRateKey, globalRateKey, hasMongoOperator } from "../src/utils/rateLimits"
import { signAs } from "./seguridad.helpers"
import { api, createBoard, createUser, firstWorkspaceId } from "./helpers"

const png = Buffer.from("89504e470d0a1a0a", "hex")

const joinWorkspace = async (ownerAuth: Record<string, string>, workspaceId: string, auth: Record<string, string>) => {
  const invitation = await api().post(`/api/workspaces/${workspaceId}/invitations`).set(ownerAuth).send({}).expect(201)
  await api().post(`/api/invitations/${invitation.body.token}/accept`).set(auth).expect(200)
}

const createTask = async (boardId: string, auth: Record<string, string>, body: Record<string, unknown> = {}) =>
  (await api().post(`/api/tasks/board/${boardId}`).set(auth).send({ title: "Revisar tablero eléctrico", ...body }).expect(201)).body

describe("el superadmin no ve el contenido de las empresas", () => {
  it("no entra a tableros, tareas, chat, pizarra ni workspaces ajenos", async () => {
    const owner = await createUser()
    const admin = await createUser({ role: "superadmin" })
    const board = (await createBoard(owner.auth)).body
    const task = await createTask(board._id, owner.auth)
    const workspaceId = await firstWorkspaceId(owner.auth)

    await api().get(`/api/boards/${board._id}`).set(admin.auth).expect(403)
    await api().get(`/api/tasks/board/${board._id}`).set(admin.auth).expect(403)
    await api().get(`/api/tasks/${task._id}`).set(admin.auth).expect(403)
    await api().get(`/api/boards/${board._id}/chat`).set(admin.auth).expect(403)
    await api().get(`/api/boards/${board._id}/files`).set(admin.auth).expect(403)
    await api().get(`/api/boards/${board._id}/whiteboard`).set(admin.auth).expect(403)
    await api().get(`/api/boards/${board._id}/report`).set(admin.auth).expect(403)
    await api().get(`/api/workspaces/${workspaceId}`).set(admin.auth).expect(403)
    await api().delete(`/api/boards/${board._id}`).set(admin.auth).expect(403)
  })

  it("el detalle de un usuario en el panel trae cifras y fechas, sin nombres ni textos", async () => {
    const owner = await createUser()
    const admin = await createUser({ role: "superadmin" })
    const board = (await createBoard(owner.auth, { name: "Obra secreta del hospital", description: "Datos internos" })).body
    await createTask(board._id, owner.auth, { title: "Tarea confidencial" })

    const res = await api().get(`/api/admin/users/${owner.id}/detail`).set(admin.auth).expect(200)
    const text = JSON.stringify(res.body)
    expect(text).not.toContain("Obra secreta")
    expect(text).not.toContain("Datos internos")
    expect(text).not.toContain("Tarea confidencial")
    expect(res.body.stats.boards).toBeGreaterThan(0)
    expect(res.body.activity.length).toBeGreaterThan(0)
  })
})

describe("quien sale de un tablero o una empresa pierde el acceso", () => {
  it("Mis tareas ya no muestra las que creó en un tablero del que salió", async () => {
    const owner = await createUser()
    const member = await createUser()
    const board = (await createBoard(owner.auth)).body
    await api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
    await createTask(board._id, member.auth, { title: "Creada por quien se irá" })

    expect((await api().get("/api/tasks/my-tasks").set(member.auth)).body).toHaveLength(1)
    await api().delete(`/api/boards/${board._id}/members/${member.id}`).set(owner.auth).expect(200)
    expect((await api().get("/api/tasks/my-tasks").set(member.auth)).body).toHaveLength(0)
  })

  it("no se vuelve con la clave antigua; al cambiarla, el dueño puede readmitir", async () => {
    const owner = await createUser()
    const member = await createUser()
    const board = (await createBoard(owner.auth)).body
    const join = (password: string) => api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password })

    await join("clave123").expect(200)
    await api().delete(`/api/boards/${board._id}/members/${member.id}`).set(owner.auth).expect(200)
    await join("clave123").expect(403)

    await api().put(`/api/boards/${board._id}`).set(owner.auth).send({ password: "claveNueva456" }).expect(200)
    await join("clave123").expect(401)
    await join("claveNueva456").expect(200)
  })

  it("al quitar a alguien del workspace pierde sus tableros, salvo los que creó", async () => {
    const owner = await createUser()
    const member = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    await joinWorkspace(owner.auth, workspaceId, member.auth)

    const company = (await createBoard(owner.auth, { workspaceId })).body
    const own = (await createBoard(member.auth, { workspaceId })).body
    await api().post("/api/boards/join").set(member.auth).send({ boardId: company._id, password: "clave123" }).expect(200)
    const task = await createTask(company._id, owner.auth, { assignees: [member.id] })

    await api().delete(`/api/workspaces/${workspaceId}/members/${member.id}`).set(owner.auth).expect(200)

    await api().get(`/api/boards/${company._id}`).set(member.auth).expect(403)
    await api().post("/api/boards/join").set(member.auth).send({ boardId: company._id, password: "clave123" }).expect(403)
    await api().get(`/api/boards/${own._id}`).set(member.auth).expect(200)
    const fresh = await api().get(`/api/tasks/${task._id}`).set(owner.auth).expect(200)
    expect(fresh.body.assignees).toHaveLength(0)
  })
})

describe("la evidencia es un registro", () => {
  it("un integrante no borra una tarea con evidencia; el dueño sí", async () => {
    const owner = await createUser()
    const member = await createUser()
    const board = (await createBoard(owner.auth)).body
    await api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
    const task = await createTask(board._id, member.auth)
    await api().post(`/api/tasks/${task._id}/evidence`).set(member.auth).attach("file", png, { filename: "foto.png", contentType: "image/png" }).expect(201)

    await api().delete(`/api/tasks/${task._id}`).set(member.auth).expect(403)
    await api().delete(`/api/tasks/${task._id}`).set(owner.auth).expect(200)
  })

  it("un integrante sí borra una tarea sin evidencia", async () => {
    const owner = await createUser()
    const member = await createUser()
    const board = (await createBoard(owner.auth)).body
    await api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
    const task = await createTask(board._id, member.auth)
    await api().delete(`/api/tasks/${task._id}`).set(member.auth).expect(200)
  })
})

describe("límites para que nadie agote el servicio gratis", () => {
  it("los tableros fuera de un workspace también tienen tope de almacenamiento", async () => {
    const owner = await createUser()
    const board = (await createBoard(owner.auth)).body
    await Board.updateOne(
      { _id: board._id },
      { $push: { files: { name: "grande.pdf", url: "/uploads/no-existe.pdf", mimeType: "application/pdf", size: 100 * 1024 * 1024, uploadedBy: owner.id, kind: "board" } } },
    )
    const res = await api().post(`/api/boards/${board._id}/files`).set(owner.auth).attach("file", png, { filename: "foto.png", contentType: "image/png" })
    expect(res.status).toBe(403)
    expect(res.body.code).toBe("PLAN_LIMIT")
  })

  it("rechaza textos gigantes con un mensaje claro, no con un error del servidor", async () => {
    const owner = await createUser()
    const board = (await createBoard(owner.auth)).body
    const task = await createTask(board._id, owner.auth)

    await api().post(`/api/tasks/board/${board._id}`).set(owner.auth).send({ title: "x".repeat(301) }).expect(400)
    await api().put(`/api/tasks/${task._id}`).set(owner.auth).send({ description: "x".repeat(20_001) }).expect(400)
    await api().post(`/api/tasks/${task._id}/comments`).set(owner.auth).send({ text: "x".repeat(5001) }).expect(400)
    await api().post(`/api/boards/${board._id}/chat`).set(owner.auth).send({ message: "x".repeat(2001) }).expect(400)
    await api().post("/api/boards").set(owner.auth).send({ name: "x".repeat(121), boardType: "personal" }).expect(400)
  })

  it("cada persona tiene un máximo de workspaces propios", async () => {
    const owner = await createUser()
    for (let i = 0; i < 4; i += 1) {
      await api().post("/api/workspaces").set(owner.auth).send({ name: `Empresa ${i}` }).expect(201)
    }
    await api().post("/api/workspaces").set(owner.auth).send({ name: "Una de más" }).expect(403)
  })

  it("no reenvía correos en ráfaga", async () => {
    const email = "rafaga@ejemplo.com"
    await api().post("/api/auth/register").send({ name: "Rafaga", email, password: "ClaveSegura123" }).expect(201)
    await api().post("/api/auth/resend-code").send({ email }).expect(200)
    await api().post("/api/auth/resend-code").send({ email }).expect(429)
  })

  it("valida el correo y el largo de la contraseña al registrarse", async () => {
    await api().post("/api/auth/register").send({ name: "A", email: "sin-arroba", password: "ClaveSegura123" }).expect(400)
    await api().post("/api/auth/register").send({ name: "A", email: "a@b.cl", password: "x".repeat(201) }).expect(400)
  })
})

describe("entradas maliciosas", () => {
  it("rechaza operadores de Mongo en el cuerpo de la petición", async () => {
    const owner = await createUser()
    await createBoard(owner.auth)
    const other = await createUser()
    await api().post("/api/boards/join").set(other.auth).send({ boardId: { $ne: null }, password: "clave123" }).expect(400)
    await api().post("/api/auth/login").send({ email: { $gt: "" }, password: { $gt: "" } }).expect(400)
  })

  it("detecta operadores anidados y deja pasar datos normales", () => {
    expect(hasMongoOperator({ a: [{ b: { $where: "1" } }] })).toBe(true)
    expect(hasMongoOperator({ title: "$100 de materiales", tags: ["a"] })).toBe(false)
    expect(hasMongoOperator(undefined)).toBe(false)
  })
})

describe("panel admin", () => {
  it("al cambiar la contraseña de alguien, su sesión deja de valer", async () => {
    const admin = await createUser({ role: "superadmin" })
    const person = await createUser()
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await api().put(`/api/admin/users/${person.id}`).set(admin.auth).send({ password: "OtraClave12345" }).expect(200)
    await api().get("/api/account/me").set(person.auth).expect(401)
  })

  it("exige 8 caracteres y no permite quitarse el propio rol", async () => {
    const admin = await createUser({ role: "superadmin" })
    const person = await createUser()
    await api().put(`/api/admin/users/${person.id}`).set(admin.auth).send({ password: "corta" }).expect(400)
    await api().put(`/api/admin/users/${admin.id}`).set(admin.auth).send({ role: "member" }).expect(400)
  })

  it("el buscador trata lo escrito como texto", async () => {
    const admin = await createUser({ role: "superadmin" })
    await api().get("/api/admin/users").query({ q: "(((" }).set(admin.auth).expect(200)
  })

  it("un miembro no entra al panel", async () => {
    const person = await createUser()
    await api().get("/api/admin/overview").set(person.auth).expect(403)
  })
})

describe("configuración del servidor", () => {
  const original = process.env.NODE_ENV
  afterEach(() => {
    process.env.NODE_ENV = original
  })

  it("sin NODE_ENV se comporta como producción: sin pagos simulados", async () => {
    const owner = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    delete process.env.NODE_ENV
    expect(isDevelopmentEnv()).toBe(false)
    await api().post("/api/billing/mock-upgrade").set(owner.auth).send({ workspaceId, plan: "enterprise" }).expect(404)
  })

  it("detecta una configuración insegura", () => {
    expect(productionConfigProblems({ JWT_SECRET: "cambia_esto_por_un_secreto_largo_y_aleatorio" })).toHaveLength(5)
    expect(
      productionConfigProblems({ JWT_SECRET: "a".repeat(48), SUPER_ADMIN_EMAIL: "a@b.cl", CORS_ORIGIN: "https://a.cl", CLIENT_URL: "https://a.cl", AWS_ACCESS_KEY_ID: "k", AWS_SECRET_ACCESS_KEY: "s", AWS_S3_BUCKET: "b" }),
    ).toHaveLength(0)
  })
})

describe("límites de peticiones en una red compartida", () => {
  const request = (fields: Partial<Request>) => ({ ip: "200.1.1.1", headers: {}, body: {}, ...fields }) as Request

  it("dos personas en el mismo wifi no comparten el cupo de inicio de sesión", () => {
    expect(authRateKey(request({ body: { email: "ana@a.cl" } }))).not.toBe(authRateKey(request({ body: { email: "beto@a.cl" } })))
    expect(authRateKey(request({ body: { email: "ana@a.cl" } }))).toBe(authRateKey(request({ body: { email: " ANA@a.cl " } })))
  })

  it("con sesión cuenta por persona; un token inventado cuenta por IP", () => {
    const token = signAs("abc")
    expect(globalRateKey(request({ headers: { authorization: `Bearer ${token}` } }))).toBe("user:abc")
    expect(globalRateKey(request({ headers: { authorization: "Bearer inventado" } }))).toMatch(/^ip:/)
  })
})
