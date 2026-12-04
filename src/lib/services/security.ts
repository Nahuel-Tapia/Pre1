import crypto from "node:crypto"
import { db, initDB } from "@/lib/db"

/** Extrae la IP real del cliente (Vercel / reverse proxy) de forma sanitizada */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip")
  if (realIp) return realIp.trim().slice(0, 64)
  return "unknown"
}

/**
 * Rate Limiter persistente en Turso/SQLite (funciona entre instancias serverless).
 * Ventana fija por clave `scope:ip`.
 */
export async function checkRateLimit(
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  await initDB()
  const now = Date.now()
  const key = `${scope}:${identifier}`.slice(0, 140)

  try {
    const res = await db.execute({
      sql: "SELECT count, reset_at as resetAt FROM rate_limits WHERE key = ? LIMIT 1",
      args: [key],
    })

    if (res.rows.length === 0 || Number(res.rows[0].resetAt) <= now) {
      const resetAt = now + windowMs
      await db.execute({
        sql: `INSERT INTO rate_limits (key, count, reset_at)
              VALUES (?, 1, ?)
              ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
        args: [key, resetAt],
      })
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterSec: Math.ceil(windowMs / 1000),
      }
    }

    const currentCount = Number(res.rows[0].count || 0)
    const resetAt = Number(res.rows[0].resetAt)
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000))

    if (currentCount >= maxRequests) {
      return { allowed: false, remaining: 0, retryAfterSec }
    }

    await db.execute({
      sql: "UPDATE rate_limits SET count = count + 1 WHERE key = ?",
      args: [key],
    })

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - currentCount - 1),
      retryAfterSec,
    }
  } catch (error) {
    console.error(`[RateLimit] Error consultando límite para ${key}:`, error)
    // Fail-open para no bloquear compras legítimas ante error transitorio de DB
    return { allowed: true, remaining: 1, retryAfterSec: 60 }
  }
}

/** Reinicia un contador de rate limit (por ej. tras login exitoso) */
export async function resetRateLimit(scope: string, identifier: string): Promise<void> {
  try {
    await initDB()
    const key = `${scope}:${identifier}`.slice(0, 140)
    await db.execute({ sql: "DELETE FROM rate_limits WHERE key = ?", args: [key] })
  } catch {
    // ignorar
  }
}

/** Genera un ID de orden criptográficamente impredecible (anti-IDOR / anti-enumeración) */
export function generateSecureOrderId(prefix: "ORD" | "ORD-TR" | "ORD-EF"): string {
  const randomHex = crypto.randomBytes(5).toString("hex").toUpperCase()
  return `${prefix}-${randomHex}`
}

/** Enmascara correos electrónicos para vistas públicas (ej. ca***@gmail.com) */
export function maskEmail(email: string): string {
  const clean = String(email || "").trim()
  const atIdx = clean.indexOf("@")
  if (atIdx <= 0) return "***"
  const local = clean.slice(0, atIdx)
  const domain = clean.slice(atIdx + 1)
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${visible}***@${domain}`
}

const MAX_RECEIPT_BINARY_BYTES = 2.5 * 1024 * 1024 // 2.5 MB exactos

/**
 * Verifica Magic Bytes reales y tamaño binario de un comprobante en Base64.
 * Impide subir HTML/JS/ejecutables disfrazados cambiando el MIME type.
 */
export function validateReceiptBinary(
  base64Clean: string,
  declaredMime: string
): { valid: boolean; normalizedMime?: string; sizeBytes?: number; error?: string } {
  const mime = declaredMime.toLowerCase().trim() === "image/jpg" ? "image/jpeg" : declaredMime.toLowerCase().trim()

  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) {
    return { valid: false, error: "Formato no permitido. Subí JPG, PNG, WEBP o PDF." }
  }

  let buf: Buffer
  try {
    buf = Buffer.from(base64Clean, "base64")
  } catch {
    return { valid: false, error: "El archivo codificado no es válido." }
  }

  if (buf.length < 16) {
    return { valid: false, error: "El comprobante está vacío o corrupto." }
  }

  if (buf.length > MAX_RECEIPT_BINARY_BYTES) {
    return { valid: false, error: "El comprobante supera el límite máximo de 2.5 MB." }
  }

  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-"

  if (mime === "image/jpeg" && !isJpeg) {
    return { valid: false, error: "El archivo no corresponde a una imagen JPEG válida." }
  }
  if (mime === "image/png" && !isPng) {
    return { valid: false, error: "El archivo no corresponde a una imagen PNG válida." }
  }
  if (mime === "image/webp" && !isWebp) {
    return { valid: false, error: "El archivo no corresponde a una imagen WEBP válida." }
  }
  if (mime === "application/pdf" && !isPdf) {
    return { valid: false, error: "El archivo no corresponde a un documento PDF válido." }
  }

  return { valid: true, normalizedMime: mime, sizeBytes: buf.length }
}

/** Registra acciones críticas del administrador en `admin_audit_log` para trazabilidad */
export async function logAdminAudit(params: {
  action: string
  actor?: string
  targetId?: string
  details?: string
  request?: Request
}): Promise<void> {
  try {
    await initDB()
    const ip = params.request ? getClientIp(params.request) : "system"
    await db.execute({
      sql: `INSERT INTO admin_audit_log (action, actor, target_id, details, ip, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        params.action,
        params.actor || "admin",
        params.targetId || null,
        params.details ? params.details.slice(0, 500) : null,
        ip,
        Date.now(),
      ],
    })
  } catch (error) {
    console.error("[AuditLog] Error registrando auditoría:", error)
  }
}

/** Indica si el entorno de producción todavía usa credenciales o secretos por defecto */
export function getSecurityStatus(): {
  usingDefaultAdminPassword: boolean
  usingDefaultJwtSecret: boolean
} {
  const getE = (k: string) => {
    try {
      const m = (import.meta as any).env?.[k]
      if (m) return String(m).trim()
    } catch { /* ignore */ }
    return typeof process !== "undefined" && process.env?.[k] ? String(process.env[k]).trim() : ""
  }

  const adminPass = getE("ADMIN_PASSWORD")
  const jwtSecret = getE("ADMIN_JWT_SECRET")

  return {
    usingDefaultAdminPassword: !adminPass || adminPass === "huazihul1927",
    usingDefaultJwtSecret: !jwtSecret || jwtSecret.length < 16,
  }
}
