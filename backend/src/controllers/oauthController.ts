import type { Request, Response } from "express"
import bcrypt from "bcryptjs"
import crypto from "crypto"
import jwt from "jsonwebtoken"
import { OAuthLoginCode } from "../models/OAuthLoginCode"
import { User, type IUser } from "../models/User"
import { webBase } from "../utils/pricing"
import { canRegister } from "../utils/registration"
import { ensurePersonalWorkspace, generateToken, resolveRoleForRegistration, sanitizeUser } from "./authController"

type Provider = "google" | "microsoft"

const MICROSOFT_PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad"
const NONCE_COOKIE = "taskboard_oauth"

const PROVIDERS = {
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    clientSecret: () => process.env.GOOGLE_CLIENT_SECRET,
  },
  microsoft: {
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    clientId: () => process.env.MICROSOFT_CLIENT_ID,
    clientSecret: () => process.env.MICROSOFT_CLIENT_SECRET,
  },
} as const

const isEnabled = (provider: Provider) => Boolean(PROVIDERS[provider].clientId() && PROVIDERS[provider].clientSecret() && process.env.API_PUBLIC_URL)

export const enabledOAuthProviders = () => ({ google: isEnabled("google"), microsoft: isEnabled("microsoft") })

const asProvider = (value: unknown): Provider | null => (value === "google" || value === "microsoft" ? value : null)

const redirectUri = (provider: Provider) => `${(process.env.API_PUBLIC_URL as string).replace(/\/$/, "")}/api/oauth/${provider}/callback`

const stateSecret = () => `oauth:${process.env.JWT_SECRET}`

interface StatePayload {
  provider: Provider
  nonce: string
  client: "web" | "mobile"
  returnTo?: string
  invitation?: string
}

const safeReturnTo = (value: unknown) => (typeof value === "string" && /^\/[A-Za-z0-9/_-]{0,300}$/.test(value) && !value.startsWith("//") ? value : undefined)

const secureCookie = () => process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test"

export const startOAuth = (req: Request, res: Response): void => {
  const provider = asProvider(req.params.provider)
  if (!provider || !isEnabled(provider)) {
    res.status(404).json({ error: "Este inicio de sesión no está disponible" })
    return
  }
  const nonce = crypto.randomBytes(24).toString("hex")
  const invitation = typeof req.query.invitation === "string" && req.query.invitation.length <= 200 ? req.query.invitation : undefined
  const state = jwt.sign(
    { provider, nonce, client: req.query.client === "mobile" ? "mobile" : "web", returnTo: safeReturnTo(req.query.returnTo), invitation } satisfies StatePayload,
    stateSecret(),
    { expiresIn: "10m" },
  )
  res.cookie(NONCE_COOKIE, nonce, { httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/api/oauth", maxAge: 600_000 })
  const url = new URL(PROVIDERS[provider].authorizeUrl)
  url.search = new URLSearchParams({
    client_id: PROVIDERS[provider].clientId() as string,
    redirect_uri: redirectUri(provider),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  }).toString()
  res.redirect(url.toString())
}

const cookieNonce = (req: Request) =>
  req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${NONCE_COOKIE}=`))
    ?.slice(NONCE_COOKIE.length + 1)

const sameText = (a: string, b: string) => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

const finish = (res: Response, state: StatePayload | null, params: Record<string, string>) => {
  res.clearCookie(NONCE_COOKIE, { path: "/api/oauth" })
  const query = new URLSearchParams(params).toString()
  if (state?.client === "mobile") return res.redirect(`taskboard://auth?${query}`)
  if (params.code) return res.redirect(`${webBase()}/auth/callback#${query}`)
  return res.redirect(`${webBase()}/auth?${new URLSearchParams({ oauth_error: params.error ?? "failed" })}`)
}

interface VerifiedIdentity {
  subject: string
  email: string
  name: string
}

const readIdToken = (provider: Provider, idToken: string, nonce: string): VerifiedIdentity | "unverified" | null => {
  const claims = jwt.decode(idToken) as Record<string, unknown> | null
  if (!claims || claims.aud !== PROVIDERS[provider].clientId() || claims.nonce !== nonce) return null
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() || typeof claims.sub !== "string") return null

  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : ""
  const name = (typeof claims.name === "string" && claims.name.trim().slice(0, 120)) || email.split("@")[0]

  if (provider === "google") {
    if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null
    return email && claims.email_verified === true ? { subject: claims.sub, email, name } : "unverified"
  }

  const tenant = typeof claims.tid === "string" ? claims.tid : ""
  if (!tenant || claims.iss !== `https://login.microsoftonline.com/${tenant}/v2.0`) return null
  const domainVerified = claims.xms_edov === true || claims.xms_edov === "1" || claims.xms_edov === 1
  if (!email || (tenant !== MICROSOFT_PERSONAL_TENANT && !domainVerified)) return "unverified"
  return { subject: `${tenant}:${claims.sub}`, email, name }
}

const unusablePassword = async () => bcrypt.hash(crypto.randomBytes(48).toString("hex"), 12)

const findOrCreateUser = async (provider: Provider, identity: VerifiedIdentity, invitation?: string): Promise<IUser | "invitation_required"> => {
  const linked = await User.findOne({ identities: { $elemMatch: { provider, subject: identity.subject } } })
  if (linked) return linked

  const existing = await User.findOne({ email: identity.email })
  if (existing) {
    existing.identities = [...(existing.identities ?? []), { provider, subject: identity.subject }]
    if (!existing.isVerified) {
      existing.password = await unusablePassword()
      existing.isVerified = true
      existing.verificationCode = undefined
      existing.verificationExpires = undefined
    }
    await existing.save()
    return existing
  }

  if (!(await canRegister(identity.email, invitation))) return "invitation_required"
  return User.create({
    name: identity.name,
    email: identity.email,
    password: await unusablePassword(),
    role: await resolveRoleForRegistration(identity.email),
    userType: "other",
    isVerified: true,
    identities: [{ provider, subject: identity.subject }],
  })
}

export const oauthCallback = async (req: Request, res: Response): Promise<void> => {
  let state: StatePayload | null = null
  try {
    const provider = asProvider(req.params.provider)
    if (!provider || !isEnabled(provider) || typeof req.query.state !== "string") return void finish(res, null, { error: "failed" })

    state = jwt.verify(req.query.state, stateSecret()) as unknown as StatePayload
    const nonce = cookieNonce(req)
    if (state.provider !== provider || !nonce || !sameText(nonce, state.nonce)) return void finish(res, state, { error: "failed" })
    if (typeof req.query.code !== "string") return void finish(res, state, { error: "cancelled" })

    const response = await fetch(PROVIDERS[provider].tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: PROVIDERS[provider].clientId() as string,
        client_secret: PROVIDERS[provider].clientSecret() as string,
        grant_type: "authorization_code",
        code: req.query.code,
        redirect_uri: redirectUri(provider),
      }),
    })
    const tokens = (await response.json().catch(() => null)) as { id_token?: string } | null
    if (!response.ok || !tokens?.id_token) return void finish(res, state, { error: "failed" })

    const identity = readIdToken(provider, tokens.id_token, state.nonce)
    if (!identity) return void finish(res, state, { error: "failed" })
    if (identity === "unverified") return void finish(res, state, { error: "email_unverified" })

    const user = await findOrCreateUser(provider, identity, state.invitation)
    if (user === "invitation_required") return void finish(res, state, { error: "invitation_required" })
    if (user.isActive === false) return void finish(res, state, { error: "disabled" })

    await ensurePersonalWorkspace(user)
    const code = crypto.randomBytes(32).toString("hex")
    await OAuthLoginCode.create({ codeHash: crypto.createHash("sha256").update(code).digest("hex"), user: user._id })
    finish(res, state, { code, ...(state.returnTo ? { returnTo: state.returnTo } : {}) })
  } catch (error) {
    console.error("[oauth] Error al iniciar sesión:", error instanceof Error ? error.message : error)
    finish(res, state, { error: "failed" })
  }
}

export const exchangeOAuthCode = async (req: Request, res: Response): Promise<void> => {
  try {
    const code = req.body?.code
    if (typeof code !== "string" || code.length > 200) {
      res.status(400).json({ error: "Código inválido" })
      return
    }
    const entry = await OAuthLoginCode.findOneAndDelete({ codeHash: crypto.createHash("sha256").update(code).digest("hex") })
    const user = entry ? await User.findById(entry.user) : null
    if (!user || user.isActive === false) {
      res.status(401).json({ error: "El inicio de sesión venció. Inténtalo de nuevo." })
      return
    }
    user.lastLoginAt = new Date()
    await user.save()
    res.json({ token: generateToken(user._id.toString()), user: sanitizeUser(user) })
  } catch (error) {
    console.error("[oauth] Error al canjear el código:", error)
    res.status(500).json({ error: "No se pudo iniciar sesión. Inténtalo de nuevo." })
  }
}
