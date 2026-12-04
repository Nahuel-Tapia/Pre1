import type { APIRoute } from "astro"
import { toggleSeatLock } from "@/lib/services/tickets"
import { getTicketCount, getDrawDate } from "@/lib/services/settings"
import { checkRateLimit, getClientIp } from "@/lib/services/security"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  try {
    const clientIp = getClientIp(request)
    const rate = await checkRateLimit("seat_lock", clientIp, 45, 60 * 1000)
    if (!rate.allowed) {
      return new Response(
        JSON.stringify({ error: "Demasiadas solicitudes seguidas. Esperá unos segundos antes de elegir otro número." }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(rate.retryAfterSec),
          },
        }
      )
    }

    const [rawDrawDate, totalTickets, body] = await Promise.all([
      getDrawDate(),
      getTicketCount(),
      request.json(),
    ])
    const drawTimestamp = new Date(rawDrawDate).getTime()
    if (!isNaN(drawTimestamp) && Date.now() >= drawTimestamp) {
      return new Response(
        JSON.stringify({ error: "🔒 ¡VENTA DE NÚMEROS FINALIZADA! El tiempo para adquirir números ha concluido." }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    }

    const { number, sessionId } = body
    const padLen = totalTickets > 999 ? 4 : 3
    const numStr = String(number ?? "").padStart(padLen, "0")
    const sessStr = String(sessionId ?? "").trim()

    if (!/^\d+$/.test(numStr) || !sessStr || sessStr.length > 100) {
      return new Response(
        JSON.stringify({ error: "Formato de número o ID de sesión inválido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const numVal = parseInt(numStr, 10)
    if (numVal < 1 || numVal > totalTickets) {
      return new Response(
        JSON.stringify({ error: `El número debe estar entre ${String(1).padStart(padLen, "0")} y ${totalTickets}.` }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const res = await toggleSeatLock(numStr, sessStr)

    if (!res.success) {
      const status = res.code === "MAX_LIMIT" ? 400 : 409
      return new Response(
        JSON.stringify({ error: res.error, code: res.code }),
        { status, headers: { "Content-Type": "application/json" } }
      )
    }

    return new Response(
      JSON.stringify(res),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error en seat-lock API:", error)
    return new Response(
      JSON.stringify({ error: "Error procesando reserva de boleto." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
