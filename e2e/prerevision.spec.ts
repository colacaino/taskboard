import { expect, test, type Page } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

const createTask = async (page: Page, title: string) => {
  await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Nueva tarea" })
  await dialog.getByLabel("Título").fill(title)
  await dialog.getByRole("button", { name: "Crear tarea" }).click()
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible()
}

const uploadEvidence = async (page: Page, title: string) => {
  await page.getByRole("button", { name: `Acciones de "${title}"` }).click()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("menuitem", { name: "Subir evidencia" }).click()
  await (await chooser).setFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG })
  await page.getByRole("dialog", { name: "Subir evidencia" }).getByRole("button", { name: "Subir evidencia" }).click()
  await expect(page.getByText("Evidencia subida")).toBeVisible()
}

test("la pre-revisión avisa al revisar si la misma foto ya se usó en otra tarea", async ({ page }) => {
  await signUp(page, "Camila Rojas")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Mantención")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Mantención" }).click()

  await createTask(page, "Revisar bomba 1")
  await uploadEvidence(page, "Revisar bomba 1")
  await page.getByRole("button", { name: "Revisar bomba 1", exact: true }).click()
  const first = page.getByRole("region", { name: "Pre-revisión automática de la evidencia" })
  await expect(first.getByText("La evidencia no muestra problemas.")).toBeVisible()
  await expect(first.getByText(/no tiene ubicación \(se subió desde la web\)/)).toBeVisible()
  await page.keyboard.press("Escape")

  await createTask(page, "Revisar bomba 2")
  await uploadEvidence(page, "Revisar bomba 2")
  await page.getByRole("button", { name: "Revisar bomba 2", exact: true }).click()
  const second = page.getByRole("region", { name: "Pre-revisión automática de la evidencia" })
  await expect(second.getByText("Hay una alerta: revísala antes de aprobar.")).toBeVisible()
  await expect(second.getByText(/ya se usó como evidencia en «Revisar bomba 1»/)).toBeVisible()
})
