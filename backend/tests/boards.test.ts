import fs from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import { Board } from "../src/models/Board"
import { api, createBoard, createUser, firstWorkspaceId } from "./helpers"

const uploadedFiles = () => (fs.existsSync("uploads") ? fs.readdirSync("uploads") : [])

describe("tableros", () => {
  it("nunca devuelve el hash de la clave del tablero", async () => {
    const owner = await createUser()
    const created = await createBoard(owner.auth)
    expect(created.status).toBe(201)
    expect(created.body.password).toBeUndefined()

    const list = await api().get("/api/boards").set(owner.auth)
    expect(JSON.stringify(list.body)).not.toContain('"password"')

    const one = await api().get(`/api/boards/${created.body._id}`).set(owner.auth)
    expect(one.body.password).toBeUndefined()
  })

  it("aplica la plantilla elegida", async () => {
    const owner = await createUser()
    const res = await createBoard(owner.auth, { template: "scrum" })
    expect(res.body.columns.map((column: { key: string }) => column.key)).toEqual(["backlog", "todo", "progress", "review", "done"])
  })

  it("aplica el límite de tableros compartidos del plan gratis", async () => {
    const owner = await createUser()
    const workspaceId = await firstWorkspaceId(owner.auth)
    for (let i = 0; i < 3; i++) expect((await createBoard(owner.auth, { workspaceId })).status).toBe(201)
    const fourth = await createBoard(owner.auth, { workspaceId })
    expect(fourth.status).toBe(403)
    expect(fourth.body.code).toBe("PLAN_LIMIT")
  })

  it("no permite crear tableros en workspaces ajenos", async () => {
    const owner = await createUser()
    const stranger = await createUser()
    const res = await createBoard(stranger.auth, { workspaceId: await firstWorkspaceId(owner.auth) })
    expect(res.status).toBe(403)
  })

  it("responde 400, no 500, ante identificadores mal formados", async () => {
    const person = await createUser()
    await api().get("/api/boards/no-es-un-id").set(person.auth).expect(400)
    await api().put("/api/tasks/123").set(person.auth).send({}).expect(400)
  })

  it("permite unirse con la clave y que el dueño quite a la persona", async () => {
    const owner = await createUser()
    const guest = await createUser()
    const board = (await createBoard(owner.auth)).body

    await api().post("/api/boards/join").set(guest.auth).send({ boardId: board._id, password: "incorrecta" }).expect(401)
    await api().post("/api/boards/join").set(guest.auth).send({ boardId: board._id, password: "clave123" }).expect(200)
    await api().get(`/api/boards/${board._id}`).set(guest.auth).expect(200)

    await api().delete(`/api/boards/${board._id}/members/${guest.id}`).set(guest.auth).expect(403)
    await api().delete(`/api/boards/${board._id}/members/${guest.id}`).set(owner.auth).expect(200)
    await api().get(`/api/boards/${board._id}`).set(guest.auth).expect(403)
  })

  it("deja salir a un miembro pero no al dueño", async () => {
    const owner = await createUser()
    const member = await createUser()
    const board = (await createBoard(owner.auth)).body
    await api().post("/api/boards/join").set(member.auth).send({ boardId: board._id, password: "clave123" }).expect(200)

    await api().post(`/api/boards/${board._id}/leave`).set(owner.auth).expect(400)
    await api().post(`/api/boards/${board._id}/leave`).set(member.auth).expect(200)
    await api().get(`/api/boards/${board._id}`).set(member.auth).expect(403)
  })
})

describe("tareas", () => {
  it("crea tareas sin descripción y solo asigna a participantes del tablero", async () => {
    const owner = await createUser()
    const outsider = await createUser()
    const board = (await createBoard(owner.auth)).body

    const res = await api()
      .post(`/api/tasks/board/${board._id}`)
      .set(owner.auth)
      .send({ title: "Revisar contrato", assignees: [owner.id, outsider.id], timeEstimate: 90 })
    expect(res.status).toBe(201)
    expect(res.body.description).toBe("")
    expect(res.body.assignees).toEqual([owner.id])
    expect(res.body.timeEstimate).toBe(90)
  })

  it("los observadores pueden ver pero no modificar", async () => {
    const owner = await createUser()
    const observer = await createUser()
    const board = (await createBoard(owner.auth)).body
    await Board.updateOne({ _id: board._id }, { $push: { observers: observer.id } })

    await api().get(`/api/tasks/board/${board._id}`).set(observer.auth).expect(200)
    await api().post(`/api/tasks/board/${board._id}`).set(observer.auth).send({ title: "No debería" }).expect(403)
  })

  it("solo permite dependencias dentro del mismo tablero", async () => {
    const owner = await createUser()
    const boardA = (await createBoard(owner.auth)).body
    const boardB = (await createBoard(owner.auth, { name: "Otro" })).body
    const taskA = (await api().post(`/api/tasks/board/${boardA._id}`).set(owner.auth).send({ title: "A" })).body
    const taskB = (await api().post(`/api/tasks/board/${boardB._id}`).set(owner.auth).send({ title: "B" })).body

    await api().post(`/api/tasks/${taskA._id}/dependencies`).set(owner.auth).send({ dependsOnId: taskB._id }).expect(400)
  })
})

describe("archivos", () => {
  it("rechaza un HTML disfrazado de PDF", async () => {
    const owner = await createUser()
    const board = (await createBoard(owner.auth)).body
    const res = await api()
      .post(`/api/boards/${board._id}/files`)
      .set(owner.auth)
      .attach("file", Buffer.from("<script>alert(1)</script>"), { filename: "factura.html", contentType: "application/pdf" })
    expect(res.status).toBe(415)
  })

  it("guarda con nombre aleatorio y sirve el archivo como descarga", async () => {
    const owner = await createUser()
    const board = (await createBoard(owner.auth)).body
    const res = await api()
      .post(`/api/boards/${board._id}/files`)
      .set(owner.auth)
      .attach("file", Buffer.from("%PDF-1.4 prueba"), { filename: "Informe final.pdf", contentType: "application/pdf" })
    expect(res.status).toBe(201)
    expect(res.body.url).toMatch(/^\/files\/\d+-[a-f0-9]{24}\.pdf\?exp=/)

    const served = await api().get(res.body.url)
    expect(served.headers["content-disposition"]).toBe("attachment")
    expect(served.headers["x-content-type-options"]).toBe("nosniff")
  })

  it("no deja archivos huérfanos cuando la subida se rechaza por permisos", async () => {
    const owner = await createUser()
    const stranger = await createUser()
    const board = (await createBoard(owner.auth)).body
    const before = uploadedFiles().length
    const res = await api()
      .post(`/api/boards/${board._id}/files`)
      .set(stranger.auth)
      .attach("file", Buffer.from("%PDF-1.4"), { filename: "x.pdf", contentType: "application/pdf" })
    expect(res.status).toBe(403)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(uploadedFiles().length).toBe(before)
  })

  it("borra del disco los archivos al eliminar el tablero", async () => {
    const owner = await createUser()
    const board = (await createBoard(owner.auth)).body
    const upload = await api()
      .post(`/api/boards/${board._id}/files`)
      .set(owner.auth)
      .attach("file", Buffer.from("%PDF-1.4"), { filename: "x.pdf", contentType: "application/pdf" })
    const stored = path.basename(upload.body.url.split("?")[0])
    expect(uploadedFiles()).toContain(stored)

    await api().delete(`/api/boards/${board._id}`).set(owner.auth).expect(200)
    expect(uploadedFiles()).not.toContain(stored)
  })
})
