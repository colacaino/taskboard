import { expect, test, type Locator, type Page } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

const SHOTS = process.env.SHOTS_DIR

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

const board = (page: Page) => page.getByRole("application", { name: /Pizarra del tablero/ })
const tool = (page: Page, name: string) => page.getByRole("toolbar", { name: "Herramientas de la pizarra" }).getByRole("button", { name })

const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const box = (await board(page).boundingBox())!
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    const t = i / 10
    await page.mouse.move(box.x + box.width * (from[0] + (to[0] - from[0]) * t), box.y + box.height * (from[1] + (to[1] - from[1]) * t))
  }
  await page.mouse.up()
}

const clickAt = async (page: Page, at: [number, number]) => {
  const box = (await board(page).boundingBox())!
  await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1])
}

const centerOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test("la pizarra es colaborativa: notas, formas, flechas, imágenes y tareas en vivo", async ({ page, browser }) => {
  await signUp(page, "Camila Rojas")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Taller de ideas")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Taller de ideas" }).click()
  const boardId = page.url().split("/board/")[1]

  const guestContext = await browser.newContext()
  const guest = await guestContext.newPage()
  await signUp(guest, "Tomás Vidal")
  await dismissOnboarding(guest)
  await guest.getByRole("button", { name: "Unirme con código" }).click()
  const join = guest.getByRole("dialog", { name: "Unirme a un tablero" })
  await join.getByLabel("Código del tablero").fill(boardId)
  await join.getByLabel("Clave").fill("clave123")
  await join.getByRole("button", { name: "Unirme" }).click()
  await guest.getByRole("link", { name: "Taller de ideas" }).click()

  for (const person of [page, guest]) {
    await person.getByRole("radio", { name: "Pizarra" }).click()
    await expect(person.getByRole("application", { name: "Pizarra del tablero, vacía" })).toBeVisible()
  }

  await expect(page.getByLabel(/En la pizarra ahora: Tomás Vidal/)).toBeVisible()
  await expect(guest.getByLabel(/En la pizarra ahora: Camila Rojas/)).toBeVisible()

  await tool(page, "Nota adhesiva (N)").click()
  await clickAt(page, [0.3, 0.35])
  await page.getByRole("textbox", { name: "Texto del elemento" }).fill("Idea del equipo")
  await page.keyboard.press("Escape")
  await expect(guest.getByRole("application", { name: "Pizarra del tablero con 1 elemento" })).toBeVisible()
  await expect(guest.getByText("Idea del equipo")).toBeVisible()

  await tool(guest, "Formas (R)").click()
  await drag(guest, [0.6, 0.3], [0.75, 0.45])
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 2 elementos" })).toBeVisible()
  await tool(guest, "Flechas y líneas (A)").click()
  const note = await centerOf(guest.getByText("Idea del equipo"))
  const box = (await board(guest).boundingBox())!
  await guest.mouse.move(note.x, note.y)
  await guest.mouse.down()
  await guest.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.38, { steps: 5 })
  await guest.mouse.move(box.x + box.width * 0.67, box.y + box.height * 0.37, { steps: 5 })
  await guest.mouse.up()
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 3 elementos" })).toBeVisible()

  await tool(page, "Seleccionar (V)").click()
  const before = await centerOf(guest.getByText("Idea del equipo"))
  const noteOnOwner = await centerOf(page.getByText("Idea del equipo"))
  await page.mouse.move(noteOnOwner.x, noteOnOwner.y)
  await page.mouse.down()
  await page.mouse.move(noteOnOwner.x, noteOnOwner.y + 150, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await centerOf(guest.getByText("Idea del equipo"))).y - before.y).toBeGreaterThan(100)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/pizarra.png` })

  await guest.keyboard.press("Control+z")
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 2 elementos" })).toBeVisible()
  await guest.keyboard.press("Control+Shift+z")
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 3 elementos" })).toBeVisible()

  await guest.getByLabel("Elegir imágenes para la pizarra").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG })
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 4 elementos" })).toBeVisible()

  await guest.reload()
  await expect(guest.getByRole("application", { name: "Pizarra del tablero con 4 elementos" })).toBeVisible()

  await page.getByText("Idea del equipo").click()
  await page.getByRole("button", { name: "Convertir la nota en tarea" }).click()
  await expect(page.getByText(/Tarea creada en/)).toBeVisible()
  await page.getByRole("radio", { name: "Tablero" }).click()
  await expect(page.getByRole("button", { name: /Idea del equipo/ }).first()).toBeVisible()
  await page.getByRole("radio", { name: "Pizarra" }).click()
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 4 elementos" })).toBeVisible()

  await expect(guest.getByRole("button", { name: "Limpiar pizarra" })).toHaveCount(0)
  await page.getByRole("button", { name: "Limpiar pizarra" }).click()
  await page.getByRole("dialog", { name: "¿Limpiar la pizarra?" }).getByRole("button", { name: "Limpiar pizarra" }).click()
  await expect(guest.getByRole("application", { name: "Pizarra del tablero, vacía" })).toBeVisible()

  await guestContext.close()
})
