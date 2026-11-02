import mongoose, { type Document, Schema } from "mongoose"

export interface UserIdentity {
  provider: "google" | "microsoft"
  subject: string
}

export interface IUser extends Document {
  identities?: UserIdentity[]
  _id: mongoose.Types.ObjectId
  name: string
  email: string
  password: string
  role: "member" | "superadmin" | "student" | "teacher"
  userType: "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other"
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  isVerified: boolean
  isActive: boolean
  verificationCode?: string
  verificationExpires?: Date
  verificationAttempts: number
  passwordChangedAt?: Date
  lastEmailSentAt?: Date
  lastLoginAt?: Date
  resetPasswordToken?: string
  resetPasswordExpires?: Date
  emailNotifications: boolean
  lastNotificationEmailAt?: Date
  createdAt: Date
  updatedAt: Date
}

const userSchema = new Schema<IUser>(
  {
    identities: {
      type: [{ _id: false, provider: { type: String, enum: ["google", "microsoft"], required: true }, subject: { type: String, required: true } }],
      default: undefined,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ["member", "superadmin", "student", "teacher"],
      default: "member",
    },
    userType: {
      type: String,
      enum: ["student", "professional", "entrepreneur", "manager", "freelancer", "other"],
      default: "other",
    },
    profession: {
      type: String,
      trim: true,
    },
    occupation: {
      type: String,
      trim: true,
    },
    organization: {
      type: String,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    city: {
      type: String,
      trim: true,
    },
    bio: {
      type: String,
      trim: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    verificationCode: {
      type: String,
      required: false,
    },
    verificationExpires: {
      type: Date,
      required: false,
    },
    verificationAttempts: {
      type: Number,
      default: 0,
    },
    lastEmailSentAt: { type: Date },
    passwordChangedAt: {
      type: Date,
      required: false,
    },
    lastLoginAt: {
      type: Date,
      required: false,
    },
    resetPasswordToken: {
      type: String,
      required: false,
    },
    resetPasswordExpires: {
      type: Date,
      required: false,
    },
    emailNotifications: {
      type: Boolean,
      default: true,
    },
    lastNotificationEmailAt: {
      type: Date,
      required: false,
    },
  },
  {
    timestamps: true,
  },
)

export const User = mongoose.model<IUser>("User", userSchema)
