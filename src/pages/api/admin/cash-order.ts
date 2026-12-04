import type { APIRoute } from "astro"
import { verifyAdminRequest, extractAdminIdentity } from "@/lib/services/auth"
import { getTicketPrice } from "@/lib/services/settings"
import { createCashOrderAtomic } from "@/lib/services/tickets"
import { logAdminAudit } from "@/lib/services/security"
import { db, initDB } from "@/lib/db"

export const prerender = false

/**
 * Obtener lista rápida de números disponibles para el selector manual de caja
 */
export const GET: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    await initDB()
    const res = await db.execute(
      "SELECT number FROM tickets WHERE status = 'available' ORDER BY CAST(number AS INTEGER) ASC"
    )

    const availableNumbers = res.rows.map((r) => String(r.number))
    const unitPrice = await getTicketPrice()

    return new Response(
      JSON.stringify({
        success: true,
        availableNumbers,
        count: availableNumbers.length,
        unitPrice,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error al obtener boletos disponibles para caja:", error)
    return new Response(
      JSON.stringify({ error: "Error interno al consultar boletos disponibles." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}

/**
 * Registrar cobro en efectivo y adjudicación inmediata de boletos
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
    const { buyerName, buyerDni, buyerPhone, buyerEmail, ticketCount, selectedNumbers } = body

    if (!buyerName || typeof buyerName !== "string" || !buyerName.trim()) {
      return new Response(
        JSON.stringify({ error: "El nombre del comprador es obligatorio." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    if (!buyerDni || typeof buyerDni !== "string" || !buyerDni.trim()) {
      return new Response(
        JSON.stringify({ error: "El DNI del comprador es obligatorio." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    if (!buyerPhone || typeof buyerPhone !== "string" || !buyerPhone.trim()) {
      return new Response(
        JSON.stringify({ error: "El teléfono / WhatsApp es obligatorio para enviar el comprobante." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const manualList = Array.isArray(selectedNumbers) ? selectedNumbers.map(String).filter(Boolean) : []
    const count = manualList.length > 0 ? manualList.length : Number(ticketCount)

    if (isNaN(count) || count <= 0) {
      return new Response(
        JSON.stringify({ error: "Debe seleccionar o ingresar al menos 1 boleto." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const unitPrice = await getTicketPrice()
    const totalAmount = count * unitPrice

    const result = await createCashOrderAtomic({
      buyerName: buyerName.trim(),
      buyerDni: buyerDni.trim(),
      buyerPhone: buyerPhone.trim(),
      buyerEmail: buyerEmail ? String(buyerEmail).trim() : undefined,
      ticketCount: count,
      totalAmount,
      selectedNumbers: manualList.length > 0 ? manualList : undefined,
    })

    if (!result.success || !result.orderId || !result.numbers) {
      return new Response(
        JSON.stringify({ error: result.error || "No se pudo registrar la venta en efectivo." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    // Armado de enlace de WhatsApp con formato argentino (soporta 0264..., 264..., 549...)
    const cleanDigits = buyerPhone.replace(/\D/g, "")
    let waPhone = cleanDigits
    if (waPhone.startsWith("0") && waPhone.length >= 10) {
      waPhone = waPhone.slice(1)
    }
    if (waPhone.length === 10 && !waPhone.startsWith("54")) {
      waPhone = `549${waPhone}`
    } else if (waPhone.length === 11 && waPhone.startsWith("11")) {
      waPhone = `549${waPhone}`
    }

    const formattedNumbers = result.numbers.join(", ")
    const envSiteUrl =
      (typeof process !== "undefined" && (process.env.SITE_URL || process.env.PUBLIC_SITE_URL)) ||
      (import.meta as any).env?.SITE_URL ||
      (import.meta as any).env?.PUBLIC_SITE_URL ||
      ""
    const reqUrl = new URL(request.url)
    const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || reqUrl.host
    const isLocalHost = !forwardedHost || forwardedHost.includes("localhost") || forwardedHost.includes("127.0.0.1")
    const proto = request.headers.get("x-forwarded-proto") || (isLocalHost ? "http" : "https")
    const origin = (
      envSiteUrl.trim() ||
      (!isLocalHost ? `${proto}://${forwardedHost}` : "https://sorteohuazihul.vercel.app")
    ).replace(/\/+$/, "")
    const misBoletosUrl = `${origin}/mis-boletos`

    const message =
      `¡Hola ${buyerName.trim()}! 👋\n\n` +
      `Te confirmamos la compra presencial de tus números en Club Huazihul para el Gran Sorteo Solidario (1º BYD Dolphin Mini 0km + 2º y 3º Motos Eléctricas) 🚗✨\n\n` +
      `📋 *Orden:* #${result.orderId}\n` +
      `🎟️ *Números asignados:* ${formattedNumbers}\n` +
      `💵 *Monto pagado en efectivo:* $${totalAmount.toLocaleString("es-AR")}\n\n` +
      `Podés consultar tus boletos oficiales en cualquier momento con tu DNI en:\n` +
      `${misBoletosUrl}\n\n` +
      `¡Muchos éxitos! 🍀`

    const whatsappUrl = `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(message)}`

    const actor = extractAdminIdentity(request)?.email || "admin"
    await logAdminAudit({
      action: "CASH_ORDER_CREATED",
      actor,
      targetId: result.orderId,
      details: `${buyerName.trim()} | DNI ${buyerDni.trim()} | ${result.numbers.length} boleto(s) | $${totalAmount}`,
      request,
    })

    return new Response(
      JSON.stringify({
        success: true,
        message: "¡Cobro en efectivo registrado exitosamente!",
        orderId: result.orderId,
        numbers: result.numbers,
        totalAmount,
        whatsappUrl,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error al procesar cobro en efectivo:", error)
    return new Response(
      JSON.stringify({ error: "Error interno procesando la venta en efectivo." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
