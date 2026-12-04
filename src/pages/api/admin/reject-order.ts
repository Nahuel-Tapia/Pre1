import type { APIRoute } from "astro"
import { rejectOrderAndReleaseTickets } from "@/lib/services/tickets"
import { verifyAdminRequest, extractAdminIdentity } from "@/lib/services/auth"
import { logAdminAudit } from "@/lib/services/security"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    const body = await request.json()
    const orderId = String(body?.orderId || "").trim()
    const reason = String(body?.reason || "").trim().slice(0, 120)

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: "ID de orden requerido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const rejectionTag = reason ? `RECHAZADO: ${reason}` : "ADMIN_REJECTED"
    const rejected = await rejectOrderAndReleaseTickets(orderId, rejectionTag)

    if (!rejected) {
      return new Response(
        JSON.stringify({
          error: "No se pudo rechazar la orden (puede que no exista o que ya haya sido aprobada/devuelta).",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const actor = extractAdminIdentity(request)?.email || "admin"
    await logAdminAudit({
      action: "ORDER_REJECTED",
      actor,
      targetId: orderId,
      details: reason || "Rechazada desde panel admin",
      request,
    })

    return new Response(
      JSON.stringify({
        success: true,
        message: `Orden #${orderId} rechazada y números liberados automáticamente a la grilla.`,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error rechazando orden desde admin:", error)
    return new Response(
      JSON.stringify({ error: "Error interno al rechazar la orden." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
