# TaskBoard móvil

App para Android y iOS hecha con Expo (SDK 58) y Expo Router. Usa el mismo backend que la web.

Qué hace:
- Inicia sesión, crea la cuenta y verifica el código.
- Muestra tus tableros. Las columnas se recorren deslizando.
- Mueve tareas: mantén presionada una tarjeta. Si la columna pide evidencia o la tarea espera a otra, te explica por qué no se puede.
- **Toma la evidencia con la cámara.** La foto se achica, se pasa a JPEG y se sube con la fecha, la hora y la ubicación. Si el teléfono informa una ubicación simulada, queda marcada.
- El supervisor aprueba o rechaza. El motivo del rechazo queda como comentario.
- Incluye checklist, cronómetro, comentarios, "Mis tareas" agrupadas por urgencia y avisos.
- Todo en vivo, por Socket.IO.

## Probarla en tu celular

1. El backend tiene que estar corriendo (`cd backend`, luego `npm run dev`).
2. En `mobile/.env`, `EXPO_PUBLIC_API_URL` tiene que apuntar a la IP de tu computador en la red Wi-Fi. No sirve `localhost`, porque el celular no es tu computador. Para ver la IP, en Windows ejecuta `ipconfig` y busca la "Dirección IPv4".
3. Ejecuta `cd mobile` y luego `npm start`.
4. Instala **Expo Go** en el celular (Play Store o App Store) y escanea el código QR que aparece en la terminal. El celular y el computador tienen que estar en la misma red Wi-Fi.

Si el celular no carga, lo más común es el firewall de Windows. Deja pasar Node.js en las redes privadas, o abre los puertos 8081 (Expo) y 5001 (backend).

Todos los módulos que usa la app vienen incluidos en Expo Go, así que no hace falta compilar nada para probarla.

## Comandos

```bash
npm start           # servidor de desarrollo (QR para Expo Go)
npm run web         # la misma app en el navegador, útil para revisar pantallas
npm run typecheck   # TypeScript
npm run lint        # ESLint de Expo
npm run doctor      # revisa dependencias y configuración
```

Para agregar librerías usa `npx expo install <paquete>`, así quedan con versiones compatibles con el SDK.

## Publicar en las tiendas (más adelante)

Con EAS, Expo compila en la nube, sin necesidad de Android Studio ni Xcode:

```bash
npx eas-cli@latest build --platform android   # Google Play: cuenta de desarrollador con pago único de US$25
npx eas-cli@latest build --platform ios       # App Store: Apple Developer Program, US$99 al año
```

Antes de compilar para las tiendas, `EXPO_PUBLIC_API_URL` tiene que apuntar al backend publicado con HTTPS.

Los enlaces de aprobación que se comparten desde el teléfono los arma el backend con su `CLIENT_URL` (la dirección pública de la web). En producción hay que configurarla; si no, el enlace apuntaría a `localhost` y el cliente no podría abrirlo.

## Estructura

```
src/app/            pantallas (cada archivo es una ruta de Expo Router)
  (auth)/           iniciar sesión, crear cuenta, verificar código
  (app)/(tabs)/     Tableros, Mis tareas, Avisos, Cuenta
  (app)/board/[id]  tablero con columnas deslizables
  (app)/task/[id]   tarea: evidencia, revisión, checklist, cronómetro, comentarios
src/components/     piezas visuales (botones, tarjetas, galería de evidencia)
src/lib/            API, sesión, tiempo real, captura de evidencia, tema
```
