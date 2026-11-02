import type { Request, Response } from "express"
import bcrypt from "bcryptjs"
import jwt from "jsonwebtoken"
import { User } from "../models/User"

const MIN_PASSWORD_LENGTH = 8

const publicUser = (user: InstanceType<typeof User>) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  userType: user.userType || "other",
  profession: user.profession || "",
  occupation: user.occupation || "",
  organization: user.organization || "",
  phone: user.phone || "",
  city: user.city || "",
  bio: user.bio || "",
  isVerified: Boolean(user.isVerified),
  isActive: user.isActive !== false,
  emailNotifications: user.emailNotifications !== false,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
})

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || undefined : undefined)

export const getMe = async (req: Request, res: Response): Promise<void> => {
  const user = await User.findById(req.userId)
  if (!user) {
    res.status(404).json({ error: "Usuario no encontrado" })
    return
  }
  res.json(publicUser(user))
}

export const updateMe = async (req: Request, res: Response): Promise<void> => {
  const user = await User.findById(req.userId)
  if (!user) {
    res.status(404).json({ error: "Usuario no encontrado" })
    return
  }

  const { name } = req.body
  if (name !== undefined) {
    const trimmed = clean(name, 80)
    if (!trimmed) {
      res.status(400).json({ error: "El nombre no puede quedar vacío" })
      return
    }
    user.name = trimmed
  }

  for (const field of ["occupation", "organization", "profession", "city", "phone"] as const) {
    if (req.body[field] !== undefined) user[field] = clean(req.body[field], 80)
  }
  if (req.body.bio !== undefined) user.bio = clean(req.body.bio, 500)
  if (typeof req.body.emailNotifications === "boolean") user.emailNotifications = req.body.emailNotifications

  await user.save()
  res.json(publicUser(user))
}

export const changePassword = async (req: Request, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    res.status(400).json({ error: "Escribe tu contraseña actual y la nueva" })
    return
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 200) {
    res.status(400).json({ error: `La contraseña nueva debe tener entre ${MIN_PASSWORD_LENGTH} y 200 caracteres` })
    return
  }

  const user = await User.findById(req.userId)
  if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
    res.status(400).json({ error: "La contraseña actual no es correcta" })
    return
  }

  user.password = await bcrypt.hash(newPassword, 12)
  user.passwordChangedAt = new Date()
  await user.save()
  req.io?.in(`user:${user._id}`).disconnectSockets()

  const token = jwt.sign({ userId: user._id.toString() }, process.env.JWT_SECRET as string, {
    expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"],
  })
  res.json({ message: "Contraseña actualizada", token })
}
