import type { APIRoute } from "astro"
import { verifyAdminRequest, extractAdminIdentity } from "@/lib/services/auth"
import { refundOrderAndReleaseTickets } from "@/lib/services/tickets"
import { logAdminAudit } from "@/lib/services/security"

export const prerender = false

/**
 * Libera los boletos de una orden (total o parcialmente) por devolución de dinero,
 * volviendo a poner los números en vigencia ('available').
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    const body = await request.json()
    const { orderId, ticketNumbers } = body

    if (!orderId || typeof orderId !== "string") {
      return new Response(
        JSON.stringify({ error: "ID de orden requerido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const cleanNumbers = Array.isArray(ticketNumbers)
      ? ticketNumbers.map(String).filter(Boolean)
      : undefined

    const res = await refundOrderAndReleaseTickets(orderId, cleanNumbers)

    if (!res.success) {
      return new Response(
        JSON.stringify({ error: res.error || "No se pudo procesar la devolución." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const countReleased = res.releasedNumbers?.length || 0
    const numbersLabel = res.releasedNumbers?.map((n) => `#${n}`).join(", ") || ""
    const message =
      res.orderStatus === "refunded"
        ? `Orden #${orderId} marcada como DEVUELTA y ${countReleased} número(s) (${numbersLabel}) puestos nuevamente en vigencia.`
        : `Se liberaron ${countReleased} número(s) (${numbersLabel}) de la orden #${orderId} y quedaron nuevamente en vigencia.`

    const actor = extractAdminIdentity(request)?.email || "admin"
    await logAdminAudit({
      action: res.orderStatus === "refunded" ? "ORDER_REFUNDED_FULL" : "ORDER_REFUNDED_PARTIAL",
      actor,
      targetId: orderId,
      details: `Liberados: ${numbersLabel || "sin números"}`,
      request,
    })

    return new Response(
      JSON.stringify({
        success: true,
        message,
        releasedNumbers: res.releasedNumbers,
        orderStatus: res.orderStatus,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error procesando devolución de orden:", error)
    return new Response(
      JSON.stringify({ error: "Error interno al procesar la devolución." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
