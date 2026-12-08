# TaskBoard

**Kanban supervisado para equipos que necesitan evidencia y aprobación.** En TaskBoard una tarea no se da por terminada solo porque alguien la movió a «Listo»: puede exigir fotos, actas o archivos y el visto bueno de un supervisor antes de cerrarse. Todo ocurre en tiempo real.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Express_5-339933?logo=node.js&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socket.io)
![Expo](https://img.shields.io/badge/Expo_/_React_Native-000020?logo=expo)
![Tests](https://img.shields.io/badge/tests-174_API_%2B_E2E_Playwright-2ea44f)

![Tablero supervisado con chat del equipo](docs/capturas/kanban.png)

| Indicadores del tablero | Pizarra colaborativa unida a las tareas |
|---|---|
| ![Indicadores](docs/capturas/indicadores.png) | ![Pizarra](docs/capturas/pizarra.png) |

> Las capturas usan los datos ficticios de `npm --prefix backend run seed:demo`.

## Qué hace

- **Flujo con revisión:** columnas que exigen evidencia, envío a revisión, aprobación o rechazo con motivo y trazabilidad completa en el historial.
- **Tiempo real:** tareas, chat, pizarra y notificaciones se sincronizan entre usuarios con Socket.IO, sin recargar.
- **Pizarra colaborativa:** notas, formas y flechas conectadas a tarjetas reales del tablero.
- **Organización del trabajo:** dependencias entre tareas, cronómetro por persona, automatizaciones, plantillas Kanban/Scrum, calendario y vista de lista.
- **Indicadores:** tiempo de entrega, tiempo de revisión, tasa de rechazo y trabajo que entra y sale, con exportación CSV.
- **Workspaces y roles:** dueño, administrador, miembro, invitado y observador de solo lectura, con invitaciones y límites por plan.
- **Resumen con IA:** resumen del estado del tablero y pre-revisión de entregas usando la API de Claude (opcional).
- **Facturación:** planes con Mercado Pago o Stripe (modo simulado en desarrollo).
- **App móvil** (Expo/React Native) para ver tareas y subir evidencia desde terreno.

## Arquitectura

```mermaid
flowchart LR
  W[Web · React 19 + Vite] -- REST + JWT --> API[API · Express 5 + TypeScript]
  M[Móvil · Expo] -- REST + JWT --> API
  W <-- Socket.IO --> API
  API --> DB[(MongoDB · Mongoose)]
  API --> S3[(Archivos · disco o S3)]
  API --> P[Mercado Pago / Stripe]
```

## Calidad

- **174 pruebas de integración** de la API (Vitest + MongoDB en memoria): autenticación, permisos, evidencia, facturación, seguridad, flujo de trabajo y más.
- **Pruebas end-to-end** con Playwright en escritorio y móvil, que levantan su propio backend, frontend y base aislada.
- TypeScript estricto en backend y frontend, ESLint y build verificados.
- Integración continua con GitHub Actions en cada push y pull request.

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
