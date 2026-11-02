import nodemailer from "nodemailer"
import { EmailUsage } from "../models/EmailUsage"
import { isDevelopmentEnv } from "./env"

interface EmailOptions {
    email: string
    subject: string
    message: string
}

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const renderHtml = (subject: string, message: string) => {
    const body = escapeHtml(message)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#4a2bd6;font-weight:600">$1</a>')
        .replace(/\b(\d{6})\b/g, '<span style="display:inline-block;padding:8px 14px;background:#ffb627;border-radius:6px;font-size:24px;font-weight:700;letter-spacing:5px;color:#2b1d00">$1</span>')
        .replace(/\n/g, "<br>")

    return `<!doctype html><html lang="es"><body style="margin:0;background:#f3f2f7;font-family:Arial,Helvetica,sans-serif;color:#1b1733">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #dedbe8;border-radius:14px;border-collapse:separate;overflow:hidden">
<tr><td style="background:#1f1452;padding:18px 28px;border-radius:13px 13px 0 0">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:22px;height:22px;background:#4a2bd6;border:2px solid #ffffff;border-radius:50%;font-size:13px;line-height:18px;text-align:center;color:#ffb627;font-weight:700">&#10003;</td>
<td style="padding-left:10px;font-size:17px;font-weight:700;color:#f1eeff;letter-spacing:-0.3px">TaskBoard</td>
</tr></table>
</td></tr>
<tr><td style="padding:24px 28px 4px;font-size:20px;line-height:26px;font-weight:700;color:#1b1733">${escapeHtml(subject)}</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:14px;line-height:22px;color:#5e5a73">${body}</td></tr>
</table>
<p style="font-size:12px;color:#8d89a0;margin-top:16px">Recibes este correo por una acción en tu cuenta de TaskBoard.</p>
</td></tr></table></body></html>`
}

const today = () => new Date().toISOString().slice(0, 10)

const countSent = () => EmailUsage.updateOne({ _id: today() }, { $inc: { sent: 1 } }, { upsert: true }).catch(() => undefined)

const senderAddress = () => process.env.MAIL_FROM || process.env.SMTP_FROM || "no-reply@taskboard.app"
const senderName = () => process.env.MAIL_FROM_NAME || process.env.SMTP_FROM_NAME || "TaskBoard"

const sendWithBrevo = async (options: EmailOptions) => {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": process.env.BREVO_API_KEY as string, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
            sender: { email: senderAddress(), name: senderName() },
            to: [{ email: options.email }],
            subject: options.subject,
            textContent: options.message,
            htmlContent: renderHtml(options.subject, options.message),
        }),
        signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`Brevo respondió ${response.status}: ${(await response.text()).slice(0, 200)}`)
}

export const emailQuotaIsTight = async (): Promise<boolean> => {
    const limit = Number(process.env.EMAIL_DAILY_LIMIT) || 300
    const usage = await EmailUsage.findById(today()).lean().catch(() => null)
    return (usage?.sent ?? 0) >= limit * 0.8
}

export const sendEmail = async (options: EmailOptions): Promise<boolean> => {
    if (process.env.BREVO_API_KEY) {
        await sendWithBrevo(options)
        await countSent()
        return true
    }

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
        if (!isDevelopmentEnv()) {
            console.error("[email] SMTP no configurado: no se pudo enviar", options.subject, "a", options.email)
        } else if (process.env.NODE_ENV !== "test") {
            console.warn(`[MOCK EMAIL] To: ${options.email} | Subject: ${options.subject}\n${options.message}`)
        }
        return false
    }

    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || "587", 10),
        secure: process.env.SMTP_PORT === "465",
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    })

    await transporter.sendMail({
        from: `${senderName()} <${senderAddress()}>`,
        to: options.email,
        subject: options.subject,
        text: options.message,
        html: renderHtml(options.subject, options.message),
    })

    await countSent()
    return true
}
