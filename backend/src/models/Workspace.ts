import mongoose, { Schema, type Document } from "mongoose"
import { PLAN_LIMITS } from "../utils/planLimits"
export type WorkspacePlan = "free" | "pro" | "team" | "enterprise" | "pilot"

export interface IPlanLimits {
    maxBoards: number
    maxMembers: number
    maxStorageMb: number
    maxAutomations: number
}

export interface IWorkspace extends Document {
    _id: mongoose.Types.ObjectId
    name: string
    slug: string
    description?: string
    owner: mongoose.Types.ObjectId
    plan: WorkspacePlan
    planLimits: IPlanLimits
    stripeCustomerId?: string
    stripeSubscriptionId?: string
    stripePriceId?: string
    billingStatus?: "active" | "past_due" | "canceled" | "unpaid" | "trialing"
    billingProvider?: "stripe" | "mercadopago"
    mpPreapprovalId?: string
    trialEndsAt?: Date
    trialUsedAt?: Date
    trialReminderSentAt?: Date
    paidUntil?: Date
    pilotStartedAt?: Date
    pilotEndsAt?: Date
    pilotReminderSentAt?: Date
    pilotEndedNoticeSentAt?: Date
    createdAt: Date
    updatedAt: Date
}

const planLimitsSchema = new Schema<IPlanLimits>(
    {
        maxBoards: { type: Number, default: 3 },
        maxMembers: { type: Number, default: 5 },
        maxStorageMb: { type: Number, default: 100 },
        maxAutomations: { type: Number, default: 2 },
    },
    { _id: false },
)

const workspaceSchema = new Schema<IWorkspace>(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 80,
        },
        slug: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            index: true,
        },
        description: {
            type: String,
            trim: true,
            maxlength: 300,
        },
        owner: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        plan: {
            type: String,
            enum: ["free", "pro", "team", "enterprise", "pilot"],
            default: "free",
        },
        planLimits: {
            type: planLimitsSchema,
            default: () => PLAN_LIMITS.free,
        },
        stripeCustomerId: { type: String, trim: true },
        stripeSubscriptionId: { type: String, trim: true },
        stripePriceId: { type: String, trim: true },
        billingStatus: {
            type: String,
            enum: ["active", "past_due", "canceled", "unpaid", "trialing"],
        },
        billingProvider: { type: String, enum: ["stripe", "mercadopago"] },
        mpPreapprovalId: { type: String, trim: true },
        trialEndsAt: { type: Date },
        trialUsedAt: { type: Date },
        trialReminderSentAt: { type: Date },
        paidUntil: { type: Date },
        pilotStartedAt: { type: Date },
        pilotEndsAt: { type: Date },
        pilotReminderSentAt: { type: Date },
        pilotEndedNoticeSentAt: { type: Date },
    },
    {
        timestamps: true,
    },
)

export const Workspace = mongoose.model<IWorkspace>("Workspace", workspaceSchema)
