import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test.describe.configure({ mode: "serial" })

test("la landing explica el producto y lleva al registro", async ({ page }) => {
  await page.goto("/")
  await expect(page).toHaveTitle("TaskBoard")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nada se da por terminado sin el visto bueno.")
  await expect(page.getByRole("heading", { name: "Precios" })).toBeVisible()
  await page.getByRole("link", { name: "Crear cuenta gratis" }).first().click()
  await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible()
})

test("flujo completo: registro, tablero Scrum, tarea, comentario, revisión e invitación", async ({ page, browser }) => {
  await signUp(page, "Camila Rojas")
  await expect(page.getByRole("dialog", { name: /Te damos la bienvenida/ })).toBeVisible()
  await page.getByRole("button", { name: "Crear mi primer tablero" }).click()

  const createDialog = page.getByRole("dialog", { name: "Nuevo tablero" })
  await createDialog.getByLabel("Nombre").fill("Lanzamiento app móvil")
  await createDialog.getByText("Con supervisión").click()
  await createDialog.getByText("Scrum", { exact: true }).click()
  await createDialog.getByRole("button", { name: "Opciones avanzadas" }).click()
  await createDialog.getByLabel("Clave para unirse").fill("clave123")
  await createDialog.getByRole("button", { name: "Crear tablero" }).click()
  await expect(page.getByText('Tablero "Lanzamiento app móvil" creado')).toBeVisible()

  await page.getByRole("link", { name: "Lanzamiento app móvil" }).click()
  await expect(page).toHaveTitle("Lanzamiento app móvil | TaskBoard")
  for (const column of ["Backlog", "To Do", "In Progress", "Review", "Done"]) {
    await expect(page.getByRole("region", { name: column })).toBeVisible()
  }

  await page.keyboard.press("n")
  const taskDialog = page.getByRole("dialog", { name: "Nueva tarea" })
  await taskDialog.getByLabel("Título").fill("Rediseñar onboarding")
  await taskDialog.getByLabel("Prioridad").selectOption("high")
  await taskDialog.getByRole("button", { name: "Camila Rojas" }).click()
  await taskDialog.getByRole("button", { name: "Crear tarea" }).click()
  const backlog = page.getByRole("region", { name: "Backlog" })
  await expect(backlog.getByRole("button", { name: "Rediseñar onboarding", exact: true })).toBeVisible()
  await expect(backlog.getByText("Prioridad alta")).toBeVisible()

  await backlog.getByRole("button", { name: "Rediseñar onboarding", exact: true }).click()
  const editDialog = page.getByRole("dialog", { name: "Editar tarea" })
  await editDialog.getByLabel("Escribe un comentario").fill("Primer borrador listo para revisar.")
  await editDialog.getByRole("button", { name: "Comentar" }).click()
  await expect(editDialog.getByText("Primer borrador listo para revisar.")).toBeVisible()
  await editDialog.getByRole("button", { name: "Enviar a revisión" }).click()
  await expect(editDialog.getByText("Aún no se puede enviar a revisión")).toBeVisible()
  await expect(editDialog.getByText("Falta subir evidencia")).toBeVisible()
  await expect(editDialog.getByText("Te toca empezar")).toBeVisible()

  await editDialog.getByRole("button", { name: "Empezar tarea" }).click()
  await expect(page.getByText("Tarea empezada")).toBeVisible()
  await expect(editDialog.getByRole("button", { name: /^Pausar/ })).toBeVisible()
  await expect(editDialog.getByText("Trabajando ahora")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(editDialog).toBeHidden()

  const todo = page.getByRole("region", { name: "To Do" })
  await expect(todo.getByRole("button", { name: "Rediseñar onboarding", exact: true })).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "Trabajando ahora" }).getByRole("link", { name: "Rediseñar onboarding" })).toBeVisible()

  await todo.getByRole("button", { name: 'Acciones de "Rediseñar onboarding"' }).click()
  await page.getByRole("menuitem", { name: /Mover a In Progress/ }).click()
  const progress = page.getByRole("region", { name: "In Progress" })
  await progress.getByRole("button", { name: 'Acciones de "Rediseñar onboarding"' }).click()
  await page.getByRole("menuitem", { name: /Mover a Review/ }).click()
  await expect(page.getByText(/sube primero una evidencia/)).toBeVisible()

  await progress.getByRole("button", { name: 'Acciones de "Rediseñar onboarding"' }).click()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("menuitem", { name: "Subir evidencia" }).click()
  await (await chooser).setFiles({ name: "pantallas.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF") })
  await page.getByRole("dialog", { name: "Subir evidencia" }).getByRole("button", { name: "Subir evidencia" }).click()
  await expect(page.getByText("Evidencia subida")).toBeVisible()

  await progress.getByRole("button", { name: "Rediseñar onboarding", exact: true }).click()
  await editDialog.getByRole("button", { name: "Enviar a revisión" }).click()
  await expect(editDialog.getByText("En revisión")).toBeVisible()
  await expect(editDialog.getByRole("button", { name: /^Pausar/ })).toHaveCount(0)
  await editDialog.getByRole("button", { name: "Devolver" }).click()
  const giveBack = page.getByRole("dialog", { name: "Devolver para corregir" })
  await giveBack.getByLabel("Qué hay que corregir").fill("Falta la pantalla de permisos")
  await giveBack.getByRole("button", { name: "Devolver tarea" }).click()
  await expect(editDialog.getByText("Falta la pantalla de permisos").first()).toBeVisible()
  await expect(editDialog.getByText("Te toca corregir")).toBeVisible()
  await editDialog.getByRole("button", { name: "Enviar a revisión" }).click()
  await editDialog.getByRole("button", { name: "Aprobar" }).click()
  await expect(editDialog.locator(".stamp", { hasText: "Aprobada" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(editDialog).toBeHidden()

  await page.getByRole("link", { name: "Mis tareas" }).click()
  await expect(page.getByRole("tab", { name: /Asignadas a mí/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("link", { name: "Rediseñar onboarding" }).click()
  await expect(page.getByRole("dialog", { name: "Editar tarea" })).toBeVisible()
  await page.keyboard.press("Escape")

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
  await guest.getByRole("link", { name: "Lanzamiento app móvil" }).click()
  await expect(guest.getByRole("heading", { name: "Lanzamiento app móvil" })).toBeVisible()
  await expect(guest.getByRole("region", { name: "In Progress" }).getByRole("button", { name: "Rediseñar onboarding", exact: true })).toBeVisible()

  await page.keyboard.press("n")
  const second = page.getByRole("dialog", { name: "Nueva tarea" })
  await second.getByLabel("Título").fill("Traducir al portugués")
  await second.getByRole("button", { name: "Crear tarea" }).click()
  await expect(guest.getByRole("button", { name: "Traducir al portugués", exact: true })).toBeVisible()

  await guestContext.close()
})

test("una ruta inexistente muestra la página 404", async ({ page }) => {
  await page.goto("/esto-no-existe")
  await expect(page.getByRole("heading", { name: "Esta página no existe" })).toBeVisible()
})

test("las páginas legales están enlazadas desde el registro", async ({ page }) => {
  await page.goto("/auth?mode=register")
  await expect(page.getByRole("link", { name: "términos del servicio" })).toHaveAttribute("href", "/terminos")
  await page.goto("/privacidad")
  await expect(page.getByRole("heading", { name: "Política de privacidad" })).toBeVisible()
})
