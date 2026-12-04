import type { APIRoute } from "astro"
import { db, initDB } from "@/lib/db"
import bcrypt from "bcryptjs"
import { generateAdminSessionToken } from "@/lib/services/auth"
import { checkRateLimit, getClientIp, logAdminAudit, resetRateLimit } from "@/lib/services/security"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  try {
    await initDB()
    const clientIp = getClientIp(request)

    // Protección contra fuerza bruta: máx. 5 intentos por IP cada 15 minutos
    const rate = await checkRateLimit("admin_login", clientIp, 5, 15 * 60 * 1000)
    if (!rate.allowed) {
      await logAdminAudit({
        action: "ADMIN_LOGIN_RATE_LIMITED",
        details: `Bloqueado por exceso de intentos (${rate.retryAfterSec}s)`,
        request,
      })
      return new Response(
        JSON.stringify({
          error: `Demasiados intentos fallidos. Esperá ${Math.ceil(rate.retryAfterSec / 60)} minuto(s) e intentá nuevamente.`,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(rate.retryAfterSec),
          },
        }
      )
    }

    const { email, password } = await request.json()

    if (!email || !password) {
      return new Response(
        JSON.stringify({ error: "Email y contraseña requeridos." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const normalizedEmail = String(email).trim().toLowerCase()
    const res = await db.execute({
      sql: "SELECT id, email, password_hash FROM admins WHERE email = ?",
      args: [normalizedEmail],
    })

    if (res.rows.length === 0) {
      await logAdminAudit({ action: "ADMIN_LOGIN_FAILED", actor: normalizedEmail, details: "Email inexistente", request })
      return new Response(
        JSON.stringify({ error: "Credenciales inválidas." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    const admin = res.rows[0]
    const valid = await bcrypt.compare(String(password), String(admin.password_hash))

    if (!valid) {
      await logAdminAudit({ action: "ADMIN_LOGIN_FAILED", actor: normalizedEmail, details: "Contraseña incorrecta", request })
      return new Response(
        JSON.stringify({ error: "Credenciales inválidas." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    // Login exitoso: limpiar contador de intentos fallidos y emitir cookie HttpOnly (+ Secure en HTTPS)
    await resetRateLimit("admin_login", clientIp)
    const token = generateAdminSessionToken(String(admin.id), String(admin.email))

    const reqUrl = new URL(request.url)
    const proto = request.headers.get("x-forwarded-proto") || reqUrl.protocol.replace(":", "")
    const isSecure = proto === "https" || Boolean(process.env?.VERCEL)
    const secureFlag = isSecure ? "; Secure" : ""

    await logAdminAudit({ action: "ADMIN_LOGIN_SUCCESS", actor: String(admin.email), request })

    return new Response(
      JSON.stringify({
        success: true,
        token,
        admin: { id: admin.id, email: admin.email },
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Set-Cookie": `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${secureFlag}`,
        },
      }
    )
  } catch (error) {
    console.error("Error en admin login:", error)
    return new Response(
      JSON.stringify({ error: "Error interno del servidor." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
