# Cómo publicar TaskBoard, paso a paso

Hazlo en este orden: cada paso entrega un dato que necesita el siguiente. Calcula unas 3 horas.

**Regla de oro:** las claves se pegan solo en el panel de cada servicio. Nunca en el código, en GitHub ni en un chat. Si una clave se filtra, bórrala en su servicio y crea otra.

## Cómo queda armado

| Pieza | Servicio | Qué guarda o hace | Qué pasa al llegar al límite gratis |
| --- | --- | --- | --- |
| Código | GitHub (repositorio privado) | Todo el código; publica los cambios | No aplica para este uso |
| Base de datos | MongoDB Atlas, plan Free | Cuentas, tableros, tareas | Con 512 MB, deja de guardar. Tope duro |
| Fotos y documentos | Backblaze B2 | Archivos privados | Se detiene si dejas los topes del paso 3 en cero |
| Correos | Brevo | Códigos e invitaciones | Con 300 al día, no salen más hasta el día siguiente |
| Servidor | Render, plan Free | La API y el tiempo real | Con 750 horas al mes, se suspende hasta el mes siguiente |
| Página web | Cloudflare Pages | Lo que ves en el navegador | 500 publicaciones al mes |
| App Android | Expo EAS | Crea el APK | 15 creaciones al mes |

Revisa las condiciones de cada servicio al crear la cuenta: pueden cambiar. **Si alguno pide tarjeta, detente y revisa qué cobra antes de ponerla.**

**Datos que irás anotando** (en un lugar privado, como un gestor de contraseñas):

```
MONGODB_URI, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET, AWS_REGION, S3_ENDPOINT,
BREVO_API_KEY, MAIL_FROM, dirección de Render, dirección de Cloudflare
```

## Paso 1. Subir el código a GitHub

Hecho: el código está en un repositorio privado de GitHub, sin claves ni archivos locales. Debe seguir privado porque incluye tu RUT.

## Paso 2. Base de datos en MongoDB Atlas

1. Crea una cuenta en [mongodb.com/atlas](https://www.mongodb.com/atlas) y un clúster **Free**. Elige AWS en Virginia (`us-east-1`) o la región más cercana a la que uses en Render.
2. En **Database Access**, crea un usuario `taskboard` con una contraseña larga generada por Atlas y el permiso *Read and write to any database*.
3. En **Network Access**, agrega `0.0.0.0/0`. Render gratis no tiene una dirección fija, así que por eso la contraseña debe ser larga.
4. En **Connect > Drivers**, copia la dirección y agrégale el nombre de la base:

```
mongodb+srv://taskboard:CONTRASEÑA@cluster0.xxxxx.mongodb.net/taskboard?retryWrites=true&w=majority
```

Anótala como `MONGODB_URI`. Activa también las alertas y los respaldos del clúster si Atlas los ofrece en tu plan.

## Paso 3. Fotos en Backblaze B2

1. Crea una cuenta en [backblaze.com/cloud-storage](https://www.backblaze.com/cloud-storage).
2. En **Caps & Alerts**, deja los topes diarios en **0 dólares**. Sin topes puede generar cobros.
3. En **Buckets**, crea uno con nombre único, como `taskboard-archivos-tuapellido`, y con archivos **privados**. Anótalo como `AWS_S3_BUCKET`.
4. En el detalle del bucket, copia el **Endpoint**, por ejemplo `s3.us-west-004.backblazeb2.com`:
   - `S3_ENDPOINT` = `https://s3.us-west-004.backblazeb2.com`
   - `AWS_REGION` = `us-west-004`
5. En **Application Keys**, crea una clave solo para ese bucket, con lectura y escritura:
   - `keyID` es `AWS_ACCESS_KEY_ID`
   - `applicationKey` es `AWS_SECRET_ACCESS_KEY` (se muestra una sola vez)

## Paso 4. Correos con Brevo

1. Crea una cuenta en [brevo.com](https://www.brevo.com) con el plan gratis.
2. En **Senders & IP > Senders**, agrega el correo que verán las empresas y confírmalo con el código que te llega. Anótalo como `MAIL_FROM`.
3. En **SMTP & API > API Keys**, crea una clave. Anótala como `BREVO_API_KEY`.
4. Si la seguridad de la cuenta bloquea direcciones desconocidas, desactiva ese bloqueo: Render cambia de dirección.

**Correo del piloto:** usa `taskboard@doscarlos.cl` como `MAIL_FROM`. Como `doscarlos.cl` es un dominio propio, en **Senders, Domains & Dedicated IPs > Domains** agrega `doscarlos.cl` y copia en tu proveedor del dominio los registros DNS que Brevo te muestre. Así [los correos llegan mejor](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders). Prueba con una invitación a una cuenta de Gmail y otra de Outlook antes de invitar a una empresa.

## Paso 5. Servidor en Render

1. Crea una cuenta en [render.com](https://render.com) con tu GitHub.
2. Elige **New > Blueprint** y selecciona `taskboard`. Render lee el archivo `render.yaml`.
3. Completa estas variables. Por ahora usa `https://pendiente.pages.dev` en las de la web:

| Variable | Valor |
| --- | --- |
| `MONGODB_URI` | Paso 2 |
| `SUPER_ADMIN_EMAIL` | `taskboard@doscarlos.cl`: esa cuenta tendrá el panel |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `AWS_REGION`, `S3_ENDPOINT` | Paso 3 |
| `BREVO_API_KEY`, `MAIL_FROM` | Paso 4 |
| `CLIENT_URL`, `FRONTEND_URL`, `CORS_ORIGIN` | La dirección de la web (paso 6) |
| `API_PUBLIC_URL` | La dirección de Render, por ejemplo `https://taskboard-api.onrender.com` |

Déjalas sin `/` al final. `JWT_SECRET` se genera solo.

4. Publica y abre `https://TU-SERVIDOR.onrender.com/api/health`. Debe decir `"status":"ok"`.

Si no arranca, los registros de Render indican qué variable falta. El servidor se niega a partir sin almacenamiento de archivos: así no pierdes fotos sin darte cuenta.

## Paso 6. Página web en Cloudflare Pages

1. Crea una cuenta en [cloudflare.com](https://www.cloudflare.com).
2. En **Workers & Pages > Create > Pages**, conecta GitHub y elige `taskboard`.
3. Configura:
   - Directorio raíz: `frontend`
   - Comando de compilación: `npm run build`
   - Carpeta de salida: `dist`
   - Variables: `VITE_API_URL` = `https://TU-SERVIDOR.onrender.com/api` y `NODE_VERSION` = `20`
4. Publica y copia tu dirección, por ejemplo `https://taskboard.pages.dev`.
5. Vuelve a Render y reemplaza con ella `CLIENT_URL`, `FRONTEND_URL` y `CORS_ORIGIN`.

Listo cuando la portada abre sin precios y `/auth?mode=register` dice "Acceso solo con invitación".

## Paso 7. Que el servidor no se duerma

Render gratis se duerme tras 15 minutos sin uso y tarda cerca de 1 minuto en despertar. Crea un monitor gratis en [uptimerobot.com](https://uptimerobot.com) que visite `https://TU-SERVIDOR.onrender.com/api/health` cada 10 minutos. También te avisa si el servidor se cae.

Un servidor despierto todo el mes usa unas 744 de las 750 horas: no pongas otro servicio gratis en la misma cuenta de Render.

## Paso 8. Entrar con Google

1. En [console.cloud.google.com](https://console.cloud.google.com), crea un proyecto `TaskBoard`.
2. En **Google Auth Platform**, configura la pantalla de consentimiento: tipo externo, nombre TaskBoard, tu correo y los enlaces a `/terminos` y `/privacidad`. Pide solo `openid`, `email` y `profile`, y publica la app en producción.
3. En **Clients**, crea un cliente de tipo *Aplicación web* con esta URI de redirección autorizada:

```
https://TU-SERVIDOR.onrender.com/api/oauth/google/callback
```

4. En Render, agrega `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. El botón aparece solo.

## Paso 9. Entrar con Microsoft

Es opcional. Sin estas variables el botón no aparece.

1. En [entra.microsoft.com](https://entra.microsoft.com), ve a **App registrations > New registration**. Si te pide una suscripción con tarjeta, revisa qué cobra antes de seguir, o salta este paso.
2. En cuentas admitidas, elige cuentas de cualquier organización y cuentas personales de Microsoft.
3. Agrega como redirección de tipo *Web*:

```
https://TU-SERVIDOR.onrender.com/api/oauth/microsoft/callback
```

4. En **Certificates & secrets**, crea un secreto y anota su fecha de vencimiento.
5. En **Token configuration**, agrega al *ID token* los reclamos opcionales `email` y `xms_edov`. Sin ellos, las cuentas de trabajo no podrán entrar: la app rechaza un correo que Microsoft no confirme, porque así evita que alguien entre a una cuenta ajena.
6. En Render, agrega `MICROSOFT_CLIENT_ID` (el *Application ID*) y `MICROSOFT_CLIENT_SECRET`.

Las empresas con reglas estrictas pueden pedir que su administrador autorice la app, porque no estará verificada como editor. Para esos casos queda el acceso con correo y contraseña.

## Paso 10. Crear tu cuenta de administrador

1. Abre `/auth?mode=register` en tu web. El registro está cerrado, salvo para `SUPER_ADMIN_EMAIL`.
2. Si no aparece el formulario, usa **Continuar con Google** con ese correo.
3. Entra a **Administración** y revisa **Plataforma**: los medidores deben mostrar datos.

## Paso 11. Crear la app Android (APK)

1. En `mobile/eas.json`, reemplaza las dos direcciones `CAMBIAR` por las tuyas. Guarda y sube el cambio a GitHub.
2. Crea una cuenta en [expo.dev](https://expo.dev) y, desde la carpeta `mobile`, ejecuta:

```
npm install -g eas-cli
eas login
eas init
eas build --platform android --profile piloto
```

3. Al terminar, Expo entrega un enlace para descargar el APK. Compártelo con las empresas. Android pedirá permiso para instalar apps fuera de la Play Store.

iPhone requiere una cuenta de Apple Developer, que es de pago. Mientras tanto, esas personas pueden usar la web desde el navegador del teléfono.

Cada cambio en la app móvil requiere crear otro APK. Los cambios del servidor y de la web se publican solos al subirlos a GitHub.

## Paso 12. Prueba completa antes de invitar a nadie

Haz esto con una segunda cuenta tuya, simulando ser una empresa:

- [ ] Invitar desde el panel y aceptar desde el enlace en otro navegador.
- [ ] Revisar si el correo llega a la bandeja de entrada o a spam.
- [ ] Crear un tablero, una tarea y subir una foto. Abrirla y confirmar que aparece en Backblaze.
- [ ] Copiar el enlace de la foto, abrirlo en una ventana privada y quitarle lo que sigue a `?`: debe dar error.
- [ ] Reiniciar el servidor en Render y confirmar que la foto sigue ahí.
- [ ] Mover una tarea con dos navegadores abiertos y ver el cambio en vivo.
- [ ] En el teléfono: entrar, tomar una foto y verla en la web.
- [ ] Terminar el piloto de prueba, comprobar que queda en solo lectura, extenderlo y eliminar la empresa.
- [ ] Descargar un respaldo: `node backend/scripts/respaldo-db.mjs respaldo.json`, con `MONGODB_URI` definida.

## Paso 13. Invitar a la primera empresa

1. Antes, un abogado debería revisar `/terminos` y `/privacidad`, sobre todo por la Ley 21.719 y porque no publicas un domicilio.
2. En **Administración > Empresas**, usa **Invitar empresa**.
3. Revisa el panel una vez por semana. **Requiere atención** te avisa lo importante.

## Mantenimiento

- **Respaldos:** descarga un respaldo de la base cada semana y guárdalo fuera de GitHub, porque contiene datos personales. Ese respaldo **no incluye las fotos**.
- **Límites:** el panel avisa al 70 % de uso. Con 80 % del cupo diario de correos, deja de enviar avisos para reservar códigos e invitaciones.
- **Secreto de Microsoft:** vence. Anota la fecha y renuévalo antes.

## Variables de los límites del panel

En Render, `DB_LIMIT_MB` (512), `FILES_LIMIT_MB` (10240) y `EMAIL_DAILY_LIMIT` (300) solo ajustan lo que muestran los medidores. No cambian lo que cobra ni permite cada servicio.

## Abrir al público más adelante

En **Administración > Plataforma**, el botón **Abrir registro** muestra precios y permite crear cuentas. Hazlo solo con el cobro configurado y probado (ver `docs/pagos-mercadopago.md`) y con planes de pago en los servicios que lo necesiten.
