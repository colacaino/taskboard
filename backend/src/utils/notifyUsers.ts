import type { Request } from "express"
import { Notification } from "../models/Notification"
import { User } from "../models/User"
import { webBase } from "./pricing"
import { emailQuotaIsTight, sendEmail } from "./sendEmail"

export const NOTIFICATION_EMAIL_GAP_MS = 15 * 60_000

interface CreateNotificationInput {
    userId: string
    title: string
    message: string
    kind?: "info" | "warning" | "success" | "admin"
    sentBy?: string
    entityType?: "task" | "board" | "comment"
    entityId?: string
    req?: Request
}

const isOnline = async (req: Request | undefined, userId: string) => {
    if (!req?.io) return false
    try {
        return (await req.io.in(`user:${userId}`).fetchSockets()).length > 0
    } catch {
        return false
    }
}

export const emailNotification = async (input: CreateNotificationInput) => {
    if (input.kind === "admin" || (input.sentBy && input.sentBy === input.userId)) return
    if (await isOnline(input.req, input.userId)) return
    if (await emailQuotaIsTight()) return
    const now = new Date()
    const user = await User.findOneAndUpdate(
        {
            _id: input.userId,
            isActive: { $ne: false },
            emailNotifications: { $ne: false },
            $or: [{ lastNotificationEmailAt: { $exists: false } }, { lastNotificationEmailAt: { $lte: new Date(now.getTime() - NOTIFICATION_EMAIL_GAP_MS) } }],
        },
        { $set: { lastNotificationEmailAt: now } },
        { new: true },
    )
        .select("email name")
        .lean()
    if (!user) return
    const web = webBase()
    await sendEmail({
        email: user.email,
        subject: input.title,
        message: `${input.message}\n\nRevísalo en TaskBoard: ${web}/dashboard\n\nTe escribimos porque no tenías TaskBoard abierto. Puedes dejar de recibir estos correos en tu cuenta: ${web}/account`,
    })
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
    const { userId, title, message, kind = "info", sentBy, entityType, entityId, req } = input
    try {
        const notif = await Notification.create({
            user: userId,
            sentBy: sentBy ?? undefined,
            title,
            message,
            kind,
            entityType,
            entityId,
            isRead: false,
        })

        req?.io?.to(`user:${userId}`).emit("notification:new", notif)
    } catch (err) {
        console.error("[notifyUsers] Error al crear notificación:", err)
        return
    }
    if (process.env.NODE_ENV === "test" && !process.env.TEST_NOTIFICATION_EMAILS) return
    void emailNotification({ ...input, kind }).catch((err) => console.error("[notifyUsers] Error al enviar el aviso por correo:", err))
}
