import type { Request, Response } from "express"
import { Notification } from "../models/Notification"

export const listMyNotifications = async (req: Request, res: Response): Promise<void> => {
  try {
    const notifications = await Notification.find({ user: req.userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("sentBy", "name email")

    res.status(200).json(notifications)
  } catch (error) {
    console.error("Error al listar notificaciones:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const markNotificationAsRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const notification = await Notification.findOneAndUpdate(
      { _id: id, user: req.userId },
      { $set: { isRead: true } },
      { new: true },
    )

    if (!notification) {
      res.status(404).json({ error: "Notificacion no encontrada" })
      return
    }

    res.status(200).json(notification)
  } catch (error) {
    console.error("Error al marcar notificacion:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const markAllNotificationsAsRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await Notification.updateMany(
      { user: req.userId, isRead: false },
      { $set: { isRead: true } },
    )

    res.status(200).json({
      message: "Notificaciones actualizadas",
      count: result.modifiedCount,
    })
  } catch (error) {
    console.error("Error al marcar todas las notificaciones:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
