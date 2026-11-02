# TaskBoard

Kanban para equipos que necesitan revisar lo que se hace: cada tarea puede exigir evidencia y la aprobación de un supervisor antes de darse por terminada.

- **Frontend:** React 19, Vite, Tailwind CSS 4 y Radix UI (`frontend/`)
- **Backend:** Express 5, MongoDB/Mongoose, Socket.IO, Stripe y S3 opcional (`backend/`)

## Puesta en marcha

Requiere Node 20 o superior y una MongoDB (local o Atlas).

```bash
npm install            # herramientas de la raíz (pruebas e2e)
npm run install-all    # dependencias de backend y frontend
cp backend/.env.example backend/.env     # completa MONGODB_URI y JWT_SECRET
cp frontend/.env.example frontend/.env
npm run dev            # backend en :5000 y frontend en :5173
```

En desarrollo, sin SMTP configurado, los códigos de verificación se muestran en la consola del backend. El primer usuario que se registra en una base vacía recibe el rol de superadmin (solo fuera de producción).

## Pruebas

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de integración de la API (Vitest + MongoDB en memoria). No tocan tu base ni `uploads/`. |
| `npm run test:e2e` | Pruebas end-to-end en Chrome con Playwright. Levantan su propio backend, frontend y base en memoria. |
| `npm run lint` | ESLint del frontend. |

Las pruebas e2e usan el Chrome instalado en tu equipo (`channel: "chrome"`). Si no lo tienes, ejecuta `npx playwright install chromium` y quita `channel` en `playwright.config.ts`.

## Estructura

```
backend/src
  app.ts            aplicación Express y sockets (importable en pruebas)
  server.ts         arranque: conexión a MongoDB, puerto y cierre ordenado
  controllers/      lógica por recurso (auth, account, boards, tasks, workspaces, billing…)
  utils/            límites de plan, almacenamiento, correo, Stripe
backend/tests       pruebas de integración
frontend/src
  components/ui     sistema de diseño
  components/layout barra lateral, cabeceras y notificaciones
  constants/        planes y datos legales (completar antes de publicar)
e2e/                pruebas end-to-end
docs/               despliegue, sistema de diseño y notas técnicas
```

## Despliegue

Consulta [docs/deployment.md](docs/deployment.md), sobre todo la lista de comprobación final.
