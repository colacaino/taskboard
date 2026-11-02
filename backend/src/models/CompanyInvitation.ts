import mongoose, { Schema, type Document } from "mongoose"

export type CompanyInvitationStatus = "pending" | "accepted" | "revoked"
export type InvitationEmailStatus = "sent" | "not_sent"

export interface ICompanyInvitation extends Document {
  _id: mongoose.Types.ObjectId
  companyName: string
  contactName?: string
  contactEmail: string
  tokenHash: string
  status: CompanyInvitationStatus
  pilotDays: number
  maxMembers: number
  maxStorageMb: number
  expiresAt: Date
  emailStatus: InvitationEmailStatus
  emailSentAt?: Date
  createdBy: mongoose.Types.ObjectId
  acceptedAt?: Date
  acceptedBy?: mongoose.Types.ObjectId
  revokedAt?: Date
  workspace?: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const companyInvitationSchema = new Schema<ICompanyInvitation>(
  {
    companyName: { type: String, required: true, trim: true, maxlength: 80 },
    contactName: { type: String, trim: true, maxlength: 120 },
    contactEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    tokenHash: { type: String, required: true, unique: true },
    status: { type: String, enum: ["pending", "accepted", "revoked"], default: "pending" },
    pilotDays: { type: Number, required: true },
    maxMembers: { type: Number, required: true },
    maxStorageMb: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    emailStatus: { type: String, enum: ["sent", "not_sent"], default: "not_sent" },
    emailSentAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    acceptedAt: { type: Date },
    acceptedBy: { type: Schema.Types.ObjectId, ref: "User" },
    revokedAt: { type: Date },
    workspace: { type: Schema.Types.ObjectId, ref: "Workspace" },
  },
  { timestamps: true },
)

companyInvitationSchema.index({ contactEmail: 1, status: 1 })

export const CompanyInvitation = mongoose.model<ICompanyInvitation>("CompanyInvitation", companyInvitationSchema)
