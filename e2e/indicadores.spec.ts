import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

const SHOTS = process.env.SHOTS_DIR
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082", "hex")

test("los indicadores muestran el flujo y la carga, y se actualizan al mover tareas", async ({ page }) => {
  await signUp(page, "Andrea Ruiz")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Depto 302")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Depto 302" }).click()

  await page.getByRole("radio", { name: "Indicadores" }).click()
  await expect(page).toHaveURL(/vista=indicadores/)
  await expect(page.getByText("Aún no hay nada que medir")).toBeVisible()

  for (const title of ["Pintar living", "Instalar enchufes"]) {
    await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva tarea" })
    await dialog.getByLabel("Título").fill(title)
    await dialog.getByRole("button", { name: "Crear tarea" }).click()
    await expect(dialog).toHaveCount(0)
  }

  await expect(page.getByText("En los últimos 30 días no se terminaron tareas.")).toBeVisible()
  const flow = page.getByRole("region", { name: "Trabajo que entra y sale" })
  await flow.getByRole("button", { name: "Ver tabla" }).click()
  await expect(flow.getByRole("row", { name: /Últimos 7 días 2 0/ })).toBeVisible()

  await page.getByRole("radio", { name: "Tablero" }).click()
  await page.getByRole("button", { name: 'Acciones de "Pintar living"' }).click()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("menuitem", { name: "Subir evidencia" }).click()
  await (await chooser).setFiles({ name: "living.png", mimeType: "image/png", buffer: PNG })
  await page.getByRole("dialog", { name: "Subir evidencia" }).getByRole("button", { name: "Subir evidencia" }).click()
  await expect(page.getByText("Evidencia subida")).toBeVisible()
  await page.getByRole("button", { name: 'Acciones de "Pintar living"' }).click()
  await page.getByRole("menuitem", { name: "Mover a En progreso" }).click()
  await page.getByRole("button", { name: 'Acciones de "Pintar living"' }).click()
  await page.getByRole("menuitem", { name: "Mover a Listo" }).click()
  await page.getByRole("radio", { name: "Indicadores" }).click()
  await expect(page.getByText(/se terminó 1 tarea/)).toBeVisible()

  const load = page.getByRole("region", { name: "Carga del equipo" })
  await expect(load.getByText("Andrea Ruiz")).toBeVisible()
  await expect(load.getByText(/1 tarea abierta.*sin responsable/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/indicadores.png`, fullPage: true })
})
