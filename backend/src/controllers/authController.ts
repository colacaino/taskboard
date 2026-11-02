import type { Request, Response } from "express"
import bcrypt from "bcryptjs"
import jwt from "jsonwebtoken"
import { User } from "../models/User"
import { Workspace } from "../models/Workspace"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { PLAN_LIMITS } from "../utils/planLimits"
import { generateWorkspaceSlug } from "../utils/workspaceSlug"
import crypto from "crypto"
import { sendEmail } from "../utils/sendEmail"
import { isDevelopmentEnv } from "../utils/env"
import { canRegister } from "../utils/registration"

const MIN_PASSWORD_LENGTH = 8
const MAX_VERIFICATION_ATTEMPTS = 5
const MAX_PASSWORD_LENGTH = 200
const MAX_NAME_LENGTH = 120
const EMAIL_COOLDOWN_MS = 60_000
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const emailCoolingDown = (lastSent?: Date) => Boolean(lastSent && Date.now() - lastSent.getTime() < EMAIL_COOLDOWN_MS)

const generateVerificationCode = (): string => crypto.randomInt(100000, 1000000).toString()

const sendVerificationCode = async (email: string, code: string) => {
  if (isDevelopmentEnv()) {
    console.log(`Codigo de verificacion para ${email}: ${code}`)
  }
  await sendEmail({
    email,
    subject: "Tu código de verificación - TaskBoard",
    message: `Tu código de verificación es: ${code}

Expira en 10 minutos. Si no creaste una cuenta en TaskBoard, ignora este correo.`,
  })
}

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error("JWT_SECRET no configurado")
  }
  return secret
}

export const generateToken = (userId: string): string => {
  return jwt.sign({ userId }, getJwtSecret(), {
    expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"],
  })
}

const normalizeEmail = (email: string) => email.trim().toLowerCase()

const cleanProfile = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || undefined : undefined)

export const sanitizeUser = (user: {
  _id: { toString: () => string }
  name: string
  email: string
  role: string
  userType?: string
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  isVerified?: boolean
  isActive?: boolean
  createdAt?: Date
  updatedAt?: Date
}) => ({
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
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
})

export const resolveRoleForRegistration = async (email: string) => {
  const configuredEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase()
  if (configuredEmail && email === configuredEmail) {
    return "superadmin" as const
  }

  if (isDevelopmentEnv()) {
    const existingSuperAdmin = await User.exists({ role: "superadmin" })
    if (!existingSuperAdmin) {
      return "superadmin" as const
    }
  }

  return "member" as const
}

export const ensurePersonalWorkspace = async (user: { _id: { toString: () => string }; email: string; name: string }) => {
  try {
    const hasWorkspace = await WorkspaceMember.exists({ user: user._id })
    if (hasWorkspace) return
    const userId = user._id.toString()
    const ws = await Workspace.create({
      name: `Workspace de ${user.name}`,
      slug: `${generateWorkspaceSlug(user.email, userId)}-${crypto.randomBytes(3).toString("hex")}`,
      owner: user._id,
      plan: "free",
      planLimits: PLAN_LIMITS.free,
    })
    await WorkspaceMember.create({ workspace: ws._id, user: user._id, role: "workspace_owner" })
  } catch (wsErr: unknown) {
    const msg = wsErr instanceof Error ? wsErr.message : "unknown error"
    console.warn("[workspace] personal workspace auto-create failed:", msg)
  }
}

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      name,
      email,
      password,
      userType,
      profession,
      occupation,
      organization,
      phone,
      city,
      bio,
      invitationToken,
    } = req.body

    if (!name || !email || !password) {
      res.status(400).json({ error: "Nombre, correo y contrasena son requeridos" })
      return
    }

    if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Nombre, correo y contrasena no son validos" })
      return
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres` })
      return
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({ error: `La contraseña admite hasta ${MAX_PASSWORD_LENGTH} caracteres` })
      return
    }

    if (!name.trim() || name.trim().length > MAX_NAME_LENGTH) {
      res.status(400).json({ error: `Escribe un nombre de hasta ${MAX_NAME_LENGTH} caracteres` })
      return
    }

    const normalizedEmail = normalizeEmail(email)
    if (normalizedEmail.length > 254 || !emailRegex.test(normalizedEmail)) {
      res.status(400).json({ error: "Escribe un correo válido" })
      return
    }
    const normalizedUserType =
      ["student", "professional", "entrepreneur", "manager", "freelancer", "other"].includes(
        String(userType || "").trim(),
      )
        ? userType
        : "other"

    if (!(await canRegister(normalizedEmail, invitationToken))) {
      res.status(403).json({
        error: "Por ahora TaskBoard funciona solo con invitación. Abre el enlace que te enviaron y regístrate con ese correo.",
        code: "REGISTRATION_CLOSED",
      })
      return
    }

    const existingUser = await User.findOne({ email: normalizedEmail })
    if (existingUser) {
      res.status(400).json({ error: "El correo ya esta registrado" })
      return
    }

    const hashedPassword = await bcrypt.hash(password, 12)
    const verificationCode = generateVerificationCode()
    const verificationExpires = new Date(Date.now() + 10 * 60 * 1000)
    const role = await resolveRoleForRegistration(normalizedEmail)

    const user = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role,
      userType: normalizedUserType,
      profession: cleanProfile(profession, 80),
      occupation: cleanProfile(occupation, 80),
      organization: cleanProfile(organization, 80),
      phone: cleanProfile(phone, 80),
      city: cleanProfile(city, 80),
      bio: cleanProfile(bio, 500),
      verificationCode,
      verificationExpires,
      isVerified: false,
    })

    await user.save()
    await sendVerificationCode(normalizedEmail, verificationCode)

    res.status(201).json({
      message: "Usuario registrado. Revisa tu correo para el codigo de verificacion.",
      userId: user._id,
    })
  } catch (error) {
    console.error("Error en registro:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const verify = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, code } = req.body

    if (typeof email !== "string" || !email || !code) {
      res.status(400).json({ error: "Email y codigo son requeridos" })
      return
    }

    const user = await User.findOne({ email: normalizeEmail(email) })
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }

    if (user.isVerified) {
      res.status(400).json({ error: "La cuenta ya esta verificada" })
      return
    }

    if (!user.verificationExpires || user.verificationExpires < new Date()) {
      res.status(400).json({ error: "Codigo de verificacion expirado" })
      return
    }

    if ((user.verificationAttempts || 0) >= MAX_VERIFICATION_ATTEMPTS) {
      res.status(429).json({ error: "Demasiados intentos. Solicita un nuevo código." })
      return
    }

    if (user.verificationCode !== String(code).trim()) {
      user.verificationAttempts = (user.verificationAttempts || 0) + 1
      await user.save()
      res.status(400).json({ error: "Codigo de verificacion invalido" })
      return
    }

    user.isVerified = true
    user.verificationCode = undefined
    user.verificationExpires = undefined
    user.verificationAttempts = 0
    user.lastLoginAt = new Date()
    await user.save()
    await ensurePersonalWorkspace(user)

    const token = generateToken(user._id.toString())

    res.status(200).json({
      message: "Cuenta verificada exitosamente",
      token,
      user: sanitizeUser(user),
    })
  } catch (error) {
    console.error("Error en verificacion:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      res.status(400).json({ error: "Email y contrasena son requeridos" })
      return
    }

    const user = await User.findOne({ email: normalizeEmail(email) })
    if (!user) {
      res.status(401).json({ error: "Credenciales invalidas" })
      return
    }

    if (!user.isActive) {
      res.status(403).json({ error: "La cuenta fue deshabilitada por administracion" })
      return
    }

    const isPasswordValid = await bcrypt.compare(password, user.password)
    if (!isPasswordValid) {
      res.status(401).json({ error: "Credenciales invalidas" })
      return
    }

    if (!user.isVerified) {
      res.status(403).json({
        error: "Cuenta no verificada. Revisa tu correo.",
        requiresVerification: true,
      })
      return
    }

    const jwtToken = generateToken(user._id.toString())
    user.lastLoginAt = new Date()
    await user.save()

    await ensurePersonalWorkspace(user)

    res.status(200).json({
      message: "Login exitoso",
      token: jwtToken,
      user: sanitizeUser(user),
    })
  } catch (error) {
    console.error("Error en login:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const resendCode = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body

    if (typeof email !== "string" || !email) {
      res.status(400).json({ error: "Email es requerido" })
      return
    }

    const user = await User.findOne({ email: normalizeEmail(email) })
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }

    if (user.isVerified) {
      res.status(400).json({ error: "La cuenta ya esta verificada" })
      return
    }

    if (emailCoolingDown(user.lastEmailSentAt)) {
      res.status(429).json({ error: "Ya te enviamos un código. Espera un minuto antes de pedir otro." })
      return
    }

    const verificationCode = generateVerificationCode()
    const verificationExpires = new Date(Date.now() + 10 * 60 * 1000)

    user.verificationCode = verificationCode
    user.verificationExpires = verificationExpires
    user.verificationAttempts = 0
    user.lastEmailSentAt = new Date()
    await user.save()
    await sendVerificationCode(user.email, verificationCode)

    res.status(200).json({
      message: "Codigo de verificacion reenviado",
    })
  } catch (error) {
    console.error("Error al reenviar codigo:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body

    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ error: "Email es requerido" })
      return
    }

    const user = await User.findOne({ email: normalizeEmail(email) })
    if (!user) {
      res.status(200).json({ message: "Si el correo está registrado, recibirás un enlace de recuperación." })
      return
    }

    if (emailCoolingDown(user.lastEmailSentAt)) {
      res.status(200).json({ message: "Si el correo está registrado, recibirás un enlace de recuperación." })
      return
    }

    const resetToken = crypto.randomBytes(32).toString("hex")
    const hashedToken = crypto.createHash("sha256").update(resetToken).digest("hex")

    user.resetPasswordToken = hashedToken
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000)
    user.lastEmailSentAt = new Date()

    await user.save()

    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173"
    const resetUrl = `${clientUrl}/auth/reset-password/${resetToken}`
    const message = `Has solicitado cambiar tu contraseña en TaskBoard.\n\nPor favor usa el siguiente enlace para recuperar tu cuenta:\n\n${resetUrl}\n\nSi no fuiste tú, ignora este correo.\nEste enlace expira en 1 hora.`

    await sendEmail({
      email: user.email,
      subject: "Recupera tu contraseña - TaskBoard",
      message,
    })

    res.status(200).json({ message: "Si el correo está registrado, recibirás un enlace de recuperación." })
  } catch (error) {
    console.error("Error en forgotPassword:", error)
    res.status(500).json({ error: "Error en el servidor al solicitar nueva contraseña" })
  }
}

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token } = req.params
    const { password } = req.body

    if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({ error: `La contraseña debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres` })
      return
    }

    const hashedToken = crypto.createHash("sha256").update(token).digest("hex")

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    })

    if (!user) {
      res.status(400).json({ error: "Enlace inválido o expirado" })
      return
    }

    user.password = await bcrypt.hash(password, 12)
    user.passwordChangedAt = new Date()
    user.resetPasswordToken = undefined
    user.resetPasswordExpires = undefined

    await user.save()
    req.io?.in(`user:${user._id}`).disconnectSockets()

    res.status(200).json({ message: "Contraseña actualizada exitosamente. Ya puedes iniciar sesión." })
  } catch (error) {
    console.error("Error en resetPassword:", error)
    res.status(500).json({ error: "Error al intentar cambiar la contraseña" })
  }
}
