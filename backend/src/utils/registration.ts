import crypto from "crypto"
import { AppSetting } from "../models/AppSetting"
import { CompanyInvitation } from "../models/CompanyInvitation"
import { WorkspaceInvitation } from "../models/WorkspaceInvitation"
import { isDevelopmentEnv } from "./env"

const SETTINGS_ID = "global"

export const hashInvitationToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex")

export const isRegistrationOpen = async (): Promise<boolean> => {
  const settings = await AppSetting.findById(SETTINGS_ID).lean()
  return settings ? settings.registrationOpen : isDevelopmentEnv()
}

export const setRegistrationOpen = async (open: boolean): Promise<boolean> => {
  await AppSetting.updateOne({ _id: SETTINGS_ID }, { registrationOpen: open }, { upsert: true })
  return open
}

export const canRegister = async (email: string, invitationToken: unknown): Promise<boolean> => {
  if (await isRegistrationOpen()) return true
  if (email === process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase()) return true
  if (typeof invitationToken !== "string" || !invitationToken || invitationToken.length > 200) return false

  const now = new Date()
  const company = await CompanyInvitation.exists({
    tokenHash: hashInvitationToken(invitationToken),
    contactEmail: email,
    status: "pending",
    expiresAt: { $gt: now },
  })
  if (company) return true

  const member = await WorkspaceInvitation.findOne({ token: invitationToken, status: "pending", expiresAt: { $gt: now } }).select("email").lean()
  return Boolean(member && (!member.email || member.email === email))
}
