import type React from "react"
import { Link } from "react-router-dom"
import { LEGAL } from "../constants/legal"
import { Logo } from "../components/ui"
import { useDocumentTitle } from "../utils/useDocumentTitle"

type Doc = "terms" | "privacy"

const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="mt-9 text-base font-semibold">{children}</h2>
const P = ({ children }: { children: React.ReactNode }) => <p className="mt-3 text-sm leading-relaxed text-muted">{children}</p>
const UL = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
    {items.map((item, index) => (
      <li key={index}>{item}</li>
    ))}
  </ul>
)

const Terms = () => (
  <>
    <P>
      Estos términos regulan el uso de TaskBoard, servicio ofrecido por {LEGAL.company} ({LEGAL.taxId}), en {LEGAL.country}. Al crear una cuenta los aceptas.
    </P>
    <H2>1. La cuenta</H2>
    <P>Debes dar un correo válido y mantener tu contraseña en secreto. Eres responsable de lo que se haga con tu cuenta. Puedes pedir que la eliminemos cuando quieras.</P>
    <H2>2. Tu contenido</H2>
    <P>
      Las tareas, comentarios y archivos que subes son tuyos. Nos das permiso para guardarlos y mostrarlos a las personas con acceso a cada tablero o workspace, solo para prestar
      el servicio. Los dueños y administradores de un workspace pueden ver los tableros compartidos de ese workspace.
    </P>
    <H2>3. Uso aceptable</H2>
    <UL
      items={[
        "No subas contenido ilegal, malicioso o que vulnere derechos de terceros.",
        "No intentes acceder a tableros o cuentas ajenas ni eludir los límites del plan.",
        "No uses el servicio para enviar spam ni para sobrecargar la plataforma.",
      ]}
    />
    <P>Podemos suspender cuentas que incumplan estas reglas.</P>
    <H2>4. Piloto gratuito</H2>
    <P>
      TaskBoard se ofrece hoy solo por invitación y en etapa de piloto, sin costo y sin pedir tarjeta. La invitación indica cuántos días dura y cuántas personas incluye. Al terminar,
      el espacio de la empresa queda en modo de solo lectura: se puede ver y descargar la información, pero no agregar ni cambiar nada. Terminar el piloto no genera ningún cobro. Si en
      el futuro existen planes de pago, se avisará antes y nadie pasará a uno sin aceptarlo.
    </P>
    <H2>5. Disponibilidad</H2>
    <P>Durante el piloto, TaskBoard funciona sobre servicios gratuitos: puede tardar cerca de un minuto en responder si estuvo sin uso, y no garantizamos un servicio ininterrumpido. Te recomendamos descargar periódicamente la información importante.</P>
    <H2>6. Responsabilidad</H2>
    <P>El piloto se entrega sin costo y tal como está. En la medida que la ley lo permita, no respondemos por daños indirectos ni por la pérdida de información que se haya podido descargar.</P>
    <H2>7. Cambios</H2>
    <P>Si cambiamos estos términos te avisaremos con antelación por correo o dentro de la aplicación.</P>
    <H2>8. Contacto</H2>
    <P>Escríbenos a {LEGAL.contactEmail}.</P>
  </>
)

const Privacy = () => (
  <>
    <P>
      Esta política explica qué datos personales trata TaskBoard y con qué fin. Responsable: {LEGAL.company} ({LEGAL.taxId}), {LEGAL.country}.
    </P>
    <H2>Qué datos guardamos</H2>
    <UL
      items={[
        "Cuenta: nombre, correo, contraseña cifrada y, si los completas, cargo, organización y biografía. Si entras con Google o Microsoft, recibimos tu nombre, tu correo y un identificador de esa cuenta; nunca tu contraseña de esos servicios.",
        "Contenido: tableros, tareas, comentarios, mensajes del chat y archivos que subas, como fotos de evidencia. Si la tomas desde la app móvil y lo autorizas, también el lugar donde se tomó.",
        "Actividad: historial de acciones en cada tablero (quién creó, movió o aprobó qué y cuándo).",
        "Técnicos: tu sesión se guarda en el navegador; registramos datos básicos de las peticiones (IP, fecha) por seguridad.",
      ]}
    />
    <H2>Para qué los usamos</H2>
    <UL
      items={[
        "Prestar el servicio: mostrar tu trabajo a las personas de tus tableros y enviarte notificaciones.",
        "Enviarte correos necesarios: verificación de cuenta, recuperación de contraseña e invitaciones.",
        "Prevenir fraude y abusos, y medir el uso general del servicio solo con cifras.",
      ]}
    />
    <P>No vendemos tus datos ni los usamos para publicidad. Quien administra TaskBoard ve cuentas y cifras de uso, pero no el contenido de los tableros de las empresas.</P>
    <H2>Con quién los compartimos</H2>
    <P>
      Solo con proveedores que nos ayudan a operar el servicio: alojamiento de la aplicación y de la base de datos, almacenamiento de archivos y envío de correo. También con Google o
      Microsoft si eliges entrar con ellos. Algunos de estos proveedores están fuera de Chile. Cada uno trata los datos únicamente para ese fin.
    </P>
    <H2>Cuánto tiempo</H2>
    <P>Mientras tu cuenta esté activa. Si la eliminas, borramos tu cuenta y los tableros de los que eres dueño. Al terminar un piloto, la información de la empresa se conserva en solo lectura hasta que la empresa pida eliminarla.</P>
    <H2>Tus derechos</H2>
    <P>
      Puedes corregir tus datos desde Mi cuenta, y pedir una copia o su eliminación escribiendo a {LEGAL.contactEmail}. También puedes reclamar ante la autoridad de
      protección de datos de tu país.
    </P>
    <H2>Seguridad</H2>
    <P>Las contraseñas se guardan cifradas, las conexiones van por HTTPS, el acceso a cada tablero se comprueba en el servidor en cada petición y las fotos y documentos se abren solo con enlaces que vencen.</P>
  </>
)

export const LegalPage = ({ doc }: { doc: Doc }) => {
  const title = doc === "terms" ? "Términos del servicio" : "Política de privacidad"
  useDocumentTitle(title)

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Link to="/" aria-label="TaskBoard, ir al inicio">
            <Logo />
          </Link>
          <nav className="flex gap-4 text-sm text-muted">
            <Link to="/terminos" className={doc === "terms" ? "text-ink" : "hover:text-ink"}>
              Términos
            </Link>
            <Link to="/privacidad" className={doc === "privacy" ? "text-ink" : "hover:text-ink"}>
              Privacidad
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-xs text-faint">Última actualización: {LEGAL.updatedAt}</p>
        <div className="max-w-[68ch]">{doc === "terms" ? <Terms /> : <Privacy />}</div>
      </main>
    </div>
  )
}
