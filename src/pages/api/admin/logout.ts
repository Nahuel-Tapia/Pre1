import type { APIRoute } from "astro"
import { extractAdminIdentity } from "@/lib/services/auth"
import { logAdminAudit } from "@/lib/services/security"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  const identity = extractAdminIdentity(request)
  if (identity) {
    await logAdminAudit({ action: "ADMIN_LOGOUT", actor: identity.email, request })
  }

  const reqUrl = new URL(request.url)
  const proto = request.headers.get("x-forwarded-proto") || reqUrl.protocol.replace(":", "")
  const isSecure = proto === "https" || Boolean(process.env?.VERCEL)
  const secureFlag = isSecure ? "; Secure" : ""

  return new Response(
    JSON.stringify({ success: true, message: "Sesión cerrada correctamente." }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": `admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`,
      },
    }
  )
}
