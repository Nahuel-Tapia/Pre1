import type { APIRoute } from "astro"
import { raffle } from "@/data/raffle"
import { db, initDB } from "@/lib/db"
import { createOrderWithTicketsAtomic, rejectOrderAndReleaseTickets } from "@/lib/services/tickets"
import { createMPPreference } from "@/lib/services/mercadopago"
import { getTicketPrice, getDrawDate } from "@/lib/services/settings"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  try {
    await initDB()

    // Verificar si el contador del sorteo ya finalizó
    const rawDrawDate = await getDrawDate()
    const drawTimestamp = new Date(rawDrawDate).getTime()
    if (!isNaN(drawTimestamp) && Date.now() >= drawTimestamp) {
      return new Response(
        JSON.stringify({ error: "🔒 ¡VENTA DE NÚMEROS FINALIZADA! El tiempo para adquirir números ha concluido." }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    }

    const body = await request.json()
    const { tickets, selectedNumbers, sessionId, buyer } = body

    const count = Number(tickets)
    if (!count || count < 1 || count > 5) {
      return new Response(
        JSON.stringify({ error: "Solo podés comprar entre 1 y un máximo de 5 números por reserva." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const nameStr = String(buyer?.name ?? "").trim()
    const dniStr = String(buyer?.dni ?? "").replace(/\D/g, "")
    const emailStr = String(buyer?.email ?? "").trim()
    const phoneStr = String(buyer?.phone ?? "").replace(/\D/g, "")

    const nameRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,80}$/
    if (!nameRegex.test(nameStr)) {
      return new Response(
        JSON.stringify({ error: "El nombre solo debe contener letras y un máximo de 80 caracteres." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    if (dniStr.length < 7 || dniStr.length > 8) {
      return new Response(
        JSON.stringify({ error: "El DNI debe estar conformado por 7 u 8 números." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/
    if (!emailRegex.test(emailStr)) {
      return new Response(
        JSON.stringify({ error: "El email ingresado no respeta el formato válido (debe incluir @ y dominio como .com)." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    if (phoneStr.length < 9 || phoneStr.length > 11) {
      return new Response(
        JSON.stringify({ error: "El teléfono debe contener entre 9 y 11 números." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const ticketUnitPrice = await getTicketPrice()
    const expectedAmount = count * ticketUnitPrice
    const orderId = `ORD-${Math.floor(100000 + Math.random() * 900000)}`
    const requestTarget = Array.isArray(selectedNumbers) && selectedNumbers.length > 0 ? selectedNumbers : count

    // Creación atómica de orden + reserva de tickets en la misma transacción en DB
    const reservation = await createOrderWithTicketsAtomic({
      orderId,
      buyerName: nameStr,
      buyerEmail: emailStr,
      buyerDni: dniStr,
      buyerPhone: phoneStr,
      ticketCount: count,
      totalAmount: expectedAmount,
      requestTarget,
      sessionId,
    })

    if (!reservation.success) {
      return new Response(
        JSON.stringify({ error: reservation.error || "No se pudieron reservar los números." }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      )
    }

    const reqUrl = new URL(request.url)
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || reqUrl.host
    const isLocalHost = host.includes("localhost") || host.includes("127.0.0.1")
    const proto = request.headers.get("x-forwarded-proto") || (isLocalHost ? "http" : "https")
    const baseUrl = `${proto}://${host}`

    // Crear Preferencia oficial de Mercado Pago (si falla en producción, liberar reserva y devolver error real)
    let mpRes: { initPoint: string; preferenceId?: string; isDemo: boolean }
    try {
      mpRes = await createMPPreference({
        orderId,
        ticketCount: count,
        unitPrice: ticketUnitPrice,
        totalAmount: expectedAmount,
        buyerName: nameStr,
        buyerEmail: emailStr,
        buyerDni: dniStr,
        buyerPhone: phoneStr,
        baseUrl,
      })
    } catch (mpError: any) {
      console.error(`❌ Error creando preferencia en Mercado Pago para orden ${orderId}:`, mpError?.message || mpError)
      await rejectOrderAndReleaseTickets(orderId, "MP-PREFERENCE-ERROR", { silent: true })
      return new Response(
        JSON.stringify({
          error:
            "No pudimos iniciar el pago con Mercado Pago en este momento. Tus números fueron liberados; intentá nuevamente en unos segundos.",
        }),
        { status: 502, headers: { "Content-Type": "application/json" } }
      )
    }

    return new Response(
      JSON.stringify({
        success: true,
        orderId,
        tickets: reservation.numbers,
        amount: expectedAmount,
        initPoint: mpRes.initPoint,
        isDemo: mpRes.isDemo,
        reservedUntil: reservation.reservedUntil,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error: any) {
    console.error("Error en POST /api/checkout:", error)
    const errorMsg = String(error?.message || error || "Error interno al procesar la compra.")
    return new Response(
      JSON.stringify({ error: errorMsg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
