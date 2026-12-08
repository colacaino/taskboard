import { expect, test, type Page } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

const SHOTS = process.env.SHOTS_DIR

const createTask = async (page: Page, title: string) => {
  await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Nueva tarea" })
  await dialog.getByLabel("Título").fill(title)
  await dialog.getByRole("button", { name: "Crear tarea" }).click()
  await expect(dialog).toBeHidden()
}

test("dependencias, observadores y vista recordada", async ({ page, browser }) => {
  await signUp(page, "Camila Rojas")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Obra Los Andes")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Obra Los Andes" }).click()
  const boardId = page.url().split("/board/")[1]

  await createTask(page, "Comprar materiales")
  await createTask(page, "Instalar ventanas")
  await page.getByRole("button", { name: "Instalar ventanas", exact: true }).click()
  const edit = page.getByRole("dialog", { name: "Editar tarea" })
  await edit.getByLabel("Agregar una tarea de la que depende").selectOption({ label: "Comprar materiales (Por hacer)" })
  await expect(edit.getByText(/Bloqueada: espera a 1 tarea/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dependencias.png` })
  await edit.getByRole("button", { name: "Cancelar" }).click()

  const card = page.getByRole("article").filter({ hasText: "Instalar ventanas" })
  await expect(card.getByText("Espera 1 tarea")).toBeVisible()
  await page.getByRole("button", { name: 'Acciones de "Instalar ventanas"' }).click()
  await page.getByRole("menuitem", { name: /Mover a En progreso/ }).click()
  await expect(page.getByText(/está bloqueada/)).toBeVisible()

  const guestContext = await browser.newContext()
  const guest = await guestContext.newPage()
  await signUp(guest, "Tomás Vidal")
  await dismissOnboarding(guest)
  await guest.getByRole("button", { name: "Unirme con código" }).click()
  const join = guest.getByRole("dialog", { name: "Unirme a un tablero" })
  await join.getByLabel("Código del tablero").fill(boardId)
  await join.getByLabel("Clave").fill("clave123")
  await join.getByRole("button", { name: "Unirme" }).click()
  await guest.getByRole("link", { name: "Obra Los Andes" }).click()
  await expect(guest.getByRole("button", { name: "Nueva tarea", exact: true })).toBeVisible()

  await page.getByRole("button", { name: /^Equipo, 2 personas/ }).click()
  const team = page.getByRole("dialog", { name: "Equipo del tablero" })
  await team.getByLabel("Participación de Tomás Vidal").selectOption("observer")
  await expect(page.getByText("Ahora solo mira el tablero")).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/equipo.png` })
  await page.keyboard.press("Escape")

  await expect(guest.getByRole("button", { name: "Nueva tarea", exact: true })).toHaveCount(0)
  await expect(guest.getByText("Solo mira", { exact: true })).toBeVisible()
  await guest.getByRole("button", { name: "Comprar materiales", exact: true }).click()
  const view = guest.getByRole("dialog", { name: "Ver tarea" })
  await expect(view.getByText(/Solo miras este tablero/)).toBeVisible()
  await expect(view.getByLabel("Título")).toBeDisabled()
  await expect(view.getByRole("button", { name: "Guardar cambios" })).toHaveCount(0)
  await view.getByLabel("Escribe un comentario").fill("Revisado desde terreno")
  await view.getByRole("button", { name: "Comentar" }).click()
  await expect(view.getByText("Revisado desde terreno")).toBeVisible()
  await view.getByRole("button", { name: "Cerrar" }).first().click()

  await guest.getByRole("radio", { name: "Pizarra" }).click()
  await expect(guest).toHaveURL(/vista=pizarra/)
  await guest.reload()
  await expect(guest.getByText(/no tienes permiso para editarla/)).toBeVisible()
  await expect(guest.getByRole("toolbar", { name: "Herramientas de la pizarra" })).toHaveCount(0)

  await guestContext.close()
})
