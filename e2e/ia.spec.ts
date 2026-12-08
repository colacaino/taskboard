import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

const SHOTS = process.env.SHOTS_DIR

test("el asistente resume el tablero y convierte las notas de la pizarra en tareas", async ({ page }) => {
  await signUp(page, "Camila Rojas")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Planta norte")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Planta norte" }).click()

  await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
  await page.getByRole("dialog", { name: "Nueva tarea" }).getByLabel("Título").fill("Inspección de calderas")
  await page.getByRole("dialog", { name: "Nueva tarea" }).getByRole("button", { name: "Crear tarea" }).click()

  await page.getByRole("button", { name: "Resumen", exact: true }).click()
  const summary = page.getByRole("dialog", { name: "Resumen del tablero" })
  await expect(summary.getByText("Una tarea sin responsable", { exact: true })).toBeVisible()
  await expect(summary.getByText(/Hecho por el asistente de taskboard/i)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ia-resumen.png` })
  await summary.getByRole("button", { name: /Inspección de calderas/ }).click()
  await expect(page.getByRole("dialog", { name: "Editar tarea" })).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("radio", { name: "Pizarra" }).click()
  const tools = page.getByRole("toolbar", { name: "Herramientas de la pizarra" })
  const board = page.getByRole("application", { name: /Pizarra del tablero/ })
  const box = (await board.boundingBox())!
  for (const [x, text] of [
    [0.25, "Comprar repuestos\n- Pedir cotización\n- Elegir proveedor"],
    [0.6, "Cambiar correas del ventilador"],
  ] as const) {
    await tools.getByRole("button", { name: "Nota adhesiva (N)" }).click()
    await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.4)
    await page.getByRole("textbox", { name: "Texto del elemento" }).fill(text)
    await page.keyboard.press("Escape")
  }
  await expect(page.getByRole("application", { name: "Pizarra del tablero con 2 elementos" })).toBeVisible()

  await tools.getByRole("button", { name: "Proponer tareas desde la pizarra" }).click()
  const proposal = page.getByRole("dialog", { name: "Tareas desde la pizarra" })
  await expect(proposal.getByText("Checklist: Pedir cotización · Elegir proveedor")).toBeVisible()
  await proposal.getByRole("textbox", { name: "Título de la tarea" }).first().fill("Comprar repuestos de la planta")
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ia-pizarra.png` })
  await proposal.getByRole("button", { name: "Crear 2 tareas" }).click()
  await expect(page.getByText('2 tareas creadas en "Por hacer"')).toBeVisible()

  await expect(page.getByRole("application", { name: "Pizarra del tablero con 4 elementos" })).toBeVisible()
  await page.getByRole("radio", { name: "Tablero" }).click()
  const todo = page.getByRole("region", { name: "Por hacer" })
  await expect(todo.getByRole("button", { name: "Comprar repuestos de la planta", exact: true })).toBeVisible()
  await expect(todo.getByRole("button", { name: "Cambiar correas del ventilador", exact: true })).toBeVisible()

  await page.getByRole("radio", { name: "Pizarra" }).click()
  await tools.getByRole("button", { name: "Proponer tareas desde la pizarra" }).click()
  await expect(proposal.getByText("No se encontraron acciones nuevas en la pizarra.")).toBeVisible()
})
