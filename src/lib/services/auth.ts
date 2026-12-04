import crypto from "node:crypto"

function getEnv(key: string): string | undefined {
  try {
    const metaVal = (import.meta as any).env?.[key]
    if (metaVal) return String(metaVal)
  } catch { /* ignorar */ }

  if (typeof process !== "undefined" && process.env?.[key]) {
    return process.env[key]
  }
  return undefined
}

function getSecretKey(): string {
  const explicit = getEnv("ADMIN_JWT_SECRET")
  if (explicit && explicit.length >= 16) return explicit

  // Fallback derivado de secretos privados del entorno (jamás forjable desde el código si Turso o MP están configurados)
  const runtimeEntropy = getEnv("TURSO_AUTH_TOKEN") || getEnv("RESEND_API_KEY") || getEnv("GMAIL_APP_PASSWORD")
  if (runtimeEntropy) {
    return crypto.createHash("sha256").update(`huazihul-hmac:${runtimeEntropy}`).digest("hex")
  }
  return "huazihul-sorteo-sec-key-2026-v1"
}

export function extractAdminIdentity(request: Request): { adminId: string; email: string } | null {
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization")
  let token: string | null = null
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim()
  } else {
    const cookieHeader = request.headers.get("cookie") || ""
    const match = cookieHeader.match(/admin_session=([^;]+)/)
    if (match && match[1]) token = match[1].trim()
  }

  if (!token || !isValidAdminToken(token)) return null
  try {
    const [adminId, email] = Buffer.from(token, "base64url").toString("utf-8").split(":")
    return { adminId, email }
  } catch {
    return null
  }
}

export function generateAdminSessionToken(adminId: string, email: string): string {
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000 // 24 Horas de validez
  const payloadStr = `${adminId}:${email}:${expiresAt}`
  const signature = crypto.createHmac("sha256", getSecretKey()).update(payloadStr).digest("hex")
  const token = Buffer.from(`${payloadStr}:${signature}`).toString("base64url")
  return token
}

export function isValidAdminToken(token: string | null | undefined): boolean {
  if (!token) return false
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf-8")
    const parts = decoded.split(":")
    if (parts.length !== 4) return false

    const [adminId, email, expiresAtStr, signature] = parts
    const expiresAt = Number(expiresAtStr)

    if (isNaN(expiresAt) || Date.now() > expiresAt) {
      return false
    }

    const payloadStr = `${adminId}:${email}:${expiresAtStr}`
    const expectedSignature = crypto.createHmac("sha256", getSecretKey()).update(payloadStr).digest("hex")

    const sigBuf = Buffer.from(signature)
    const expBuf = Buffer.from(expectedSignature)
    if (sigBuf.length !== expBuf.length) return false
    return crypto.timingSafeEqual(sigBuf, expBuf)
  } catch {
    return false
  }
}

export function verifyAdminRequest(request: Request): boolean {
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization")
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim()
    if (isValidAdminToken(token)) return true
  }

  const cookieHeader = request.headers.get("cookie") || ""
  const match = cookieHeader.match(/admin_session=([^;]+)/)
  if (match && match[1]) {
    const token = match[1].trim()
    if (isValidAdminToken(token)) return true
  }

  return false
}
