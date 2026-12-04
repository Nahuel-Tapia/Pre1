import type { APIRoute } from "astro"
import { initDB } from "@/lib/db"
import {
  createOrderWithTicketsAtomic,
  createTransferOrderWithReceiptAtomic,
  rejectOrderAndReleaseTickets,
} from "@/lib/services/tickets"
import { createMPPreference } from "@/lib/services/mercadopago"
import { getTicketPrice, getDrawDate, getBankTransferConfig } from "@/lib/services/settings"

export const prerender = false

const ALLOWED_RECEIPT_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"])
const MAX_RECEIPT_BASE64_LENGTH = 3_600_000 // ~2.6 MB binarios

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
    const { tickets, selectedNumbers, sessionId, buyer, paymentMethod, receipt } = body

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

    const bankConfig = await getBankTransferConfig()
    const method = String(paymentMethod || buyer?.method || "transferencia").toLowerCase()
    const ticketUnitPrice = await getTicketPrice()
    const expectedAmount = count * ticketUnitPrice

    let requestTarget: string[] | number = count
    if (Array.isArray(selectedNumbers) && selectedNumbers.length > 0) {
      const normalizedNums = Array.from(new Set(selectedNumbers.map((n: unknown) => String(n ?? "").trim()).filter(Boolean)))
      if (normalizedNums.length !== count) {
        return new Response(
          JSON.stringify({ error: "La cantidad de números seleccionados no coincide con la cantidad solicitada." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      if (normalizedNums.some((n) => !/^\d{3,4}$/.test(n))) {
        return new Response(
          JSON.stringify({ error: "Alguno de los números seleccionados tiene un formato inválido." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      requestTarget = normalizedNums
    }

    // =========================================================================
    // FLUJO 1: TRANSFERENCIA BANCARIA POR ALIAS + COMPROBANTE ADJUNTO
    // =========================================================================
    if (method === "transferencia") {
      if (!bankConfig.enabled) {
        return new Response(
          JSON.stringify({ error: "El pago por transferencia bancaria se encuentra deshabilitado temporalmente." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }

      const rawMime = String(receipt?.mimeType || "").toLowerCase().trim()
      const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime
      const rawData = String(receipt?.fileData || "").trim()
      const fileName = String(receipt?.fileName || "comprobante").trim().slice(0, 120)
      const transferRef = String(receipt?.transferReference || "").trim().slice(0, 120)

      if (!rawData || !ALLOWED_RECEIPT_MIMES.has(rawMime)) {
        return new Response(
          JSON.stringify({ error: "Debés adjuntar un comprobante de transferencia válido (JPG, PNG, WEBP o PDF)." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }

      // Quitar prefijo data:...;base64, si viene incluido y validar Base64 real
      const base64Clean = (rawData.includes(",") ? rawData.split(",").pop()! : rawData).replace(/\s+/g, "")
      if (!base64Clean || base64Clean.length < 32 || base64Clean.length > MAX_RECEIPT_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(base64Clean)) {
        return new Response(
          JSON.stringify({ error: "El comprobante adjunto no es válido o supera el tamaño máximo permitido (2.5 MB)." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }

      const orderId = `ORD-TR-${Math.floor(100000 + Math.random() * 900000)}`
      const reservation = await createTransferOrderWithReceiptAtomic({
        orderId,
        buyerName: nameStr,
        buyerEmail: emailStr,
        buyerDni: dniStr,
        buyerPhone: phoneStr,
        ticketCount: count,
        totalAmount: expectedAmount,
        requestTarget,
        sessionId,
        receipt: {
          mimeType: normalizedMime,
          fileName,
          fileData: base64Clean,
          transferReference: transferRef || undefined,
        },
      })

      if (!reservation.success) {
        return new Response(
          JSON.stringify({ error: reservation.error || "No se pudieron reservar los números." }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        )
      }

      return new Response(
        JSON.stringify({
          success: true,
          orderId,
          tickets: reservation.numbers,
          amount: expectedAmount,
          paymentMethod: "transferencia",
          status: "pending_review",
          redirectUrl: `/pago-pendiente?orderId=${encodeURIComponent(orderId)}&method=transferencia`,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }

    // =========================================================================
    // FLUJO 2: MERCADO PAGO CHECKOUT PRO (cuando está habilitado desde /admin)
    // =========================================================================
    if (!bankConfig.mercadoPagoEnabled) {
      return new Response(
        JSON.stringify({ error: "El pago online con Mercado Pago no está habilitado actualmente. Utilizá Transferencia Bancaria." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const orderId = `ORD-${Math.floor(100000 + Math.random() * 900000)}`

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
        paymentMethod: "mercadopago",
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
