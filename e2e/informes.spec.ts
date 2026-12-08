import fs from "fs"
import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test("el informe de evidencias se descarga como PDF, de una tarea y del tablero", async ({ page }) => {
  await signUp(page, "Camila Rojas")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Mantención planta")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Mantención planta" }).click()

  await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
  const taskDialog = page.getByRole("dialog", { name: "Nueva tarea" })
  await taskDialog.getByLabel("Título").fill("Cambiar filtros de aire")
  await taskDialog.getByRole("button", { name: "Crear tarea" }).click()

  await page.getByRole("button", { name: "Cambiar filtros de aire", exact: true }).click()
  const edit = page.getByRole("dialog", { name: "Editar tarea" })
  const taskDownload = page.waitForEvent("download")
  await edit.getByRole("button", { name: "Informe PDF" }).click()
  const taskFile = await taskDownload
  expect(taskFile.suggestedFilename()).toMatch(/^informe-cambiar-filtros-de-aire-\d{4}-\d{2}-\d{2}\.pdf$/)
  expect(fs.readFileSync(await taskFile.path()).subarray(0, 5).toString()).toBe("%PDF-")
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Informe de evidencias en PDF" }).click()
  const report = page.getByRole("dialog", { name: "Informe de evidencias" })
  await report.getByText("Todas", { exact: true }).click()
  const boardDownload = page.waitForEvent("download")
  await report.getByRole("button", { name: "Descargar PDF" }).click()
  const boardFile = await boardDownload
  expect(boardFile.suggestedFilename()).toMatch(/^informe-evidencias-mantencion-planta-\d{4}-\d{2}-\d{2}\.pdf$/)
  expect(fs.readFileSync(await boardFile.path()).subarray(0, 5).toString()).toBe("%PDF-")
  await expect(report).toBeHidden()

  await page.getByRole("button", { name: "Informe de evidencias en PDF" }).click()
  await report.getByLabel("Desde").fill("2026-12-31")
  await report.getByLabel("Hasta").fill("2026-01-01")
  await report.getByRole("button", { name: "Descargar PDF" }).click()
  await expect(report.getByText("La fecha de inicio es posterior a la de término.")).toBeVisible()
})
