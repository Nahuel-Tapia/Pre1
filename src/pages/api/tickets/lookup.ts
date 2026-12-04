import type { APIRoute } from "astro"
import { db, initDB } from "@/lib/db"
import { cleanupExpiredReservations } from "@/lib/services/tickets"
import { checkRateLimit, getClientIp, maskEmail } from "@/lib/services/security"

export const prerender = false

export const GET: APIRoute = async ({ request }) => {
  try {
    const clientIp = getClientIp(request)
    const rate = await checkRateLimit("ticket_lookup", clientIp, 20, 60 * 1000)
    if (!rate.allowed) {
      return new Response(
        JSON.stringify({ error: "Demasiadas consultas seguidas. Esperá un minuto e intentá nuevamente." }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(rate.retryAfterSec),
          },
        }
      )
    }

    await initDB()
    await cleanupExpiredReservations()

    const url = new URL(request.url)
    const query = url.searchParams.get("query")?.trim()

    if (!query) {
      return new Response(
        JSON.stringify({ error: "Ingresá un DNI o Email válido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    // Permitir buscar DNI aunque el usuario ingrese puntos, guiones o espacios (ej: 40.123.456)
    const cleanDniQuery = !query.includes("@") && /^[\d.\-\s]+$/.test(query) ? query.replace(/\D/g, "") : query

    // 1. Buscar órdenes aprobadas o en verificación de transferencia asociadas al DNI o Email
    const ordersRes = await db.execute({
      sql: `SELECT 
              id, 
              buyer_name as buyerName, 
              buyer_email as buyerEmail, 
              buyer_dni as buyerDni, 
              ticket_count as ticketCount, 
              total_amount as totalAmount, 
              status, 
              payment_method as paymentMethod,
              selected_numbers as selectedNumbers,
              created_at as createdAt 
            FROM orders 
            WHERE (buyer_dni = ? OR buyer_dni = ? OR LOWER(buyer_email) = LOWER(?)) AND status IN ('approved', 'pending_review')
            ORDER BY created_at DESC`,
      args: [query, cleanDniQuery, query],
    })

    if (ordersRes.rows.length === 0) {
      return new Response(
        JSON.stringify({ success: true, orders: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }

    const parseSelectedNumbers = (raw: unknown): string[] => {
      if (!raw) return []
      const str = String(raw).trim()
      if (!str) return []
      if (str.startsWith("[")) {
        try {
          const parsed = JSON.parse(str)
          if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean)
        } catch { /* ignore */ }
      }
      return str.split(",").map((s) => s.trim()).filter(Boolean)
    }

    // 2. Cargar los números de tickets para cada orden encontrada
    const orders = []
    for (const row of ordersRes.rows) {
      const orderId = String(row.id)
      const ticketsRes = await db.execute({
        sql: "SELECT number FROM tickets WHERE order_id = ? ORDER BY CAST(number AS INTEGER) ASC",
        args: [orderId],
      })

      let tickets = ticketsRes.rows.map((t) => String(t.number))
      if (tickets.length === 0 && row.selectedNumbers) {
        tickets = parseSelectedNumbers(row.selectedNumbers)
      }

      orders.push({
        id: orderId,
        buyerName: String(row.buyerName),
        buyerEmail: maskEmail(String(row.buyerEmail)),
        buyerDni: String(row.buyerDni),
        ticketCount: Number(row.ticketCount),
        totalAmount: Number(row.totalAmount),
        status: String(row.status),
        paymentMethod: String(row.paymentMethod || ""),
        createdAt: Number(row.createdAt),
        tickets,
      })
    }

    return new Response(
      JSON.stringify({ success: true, orders }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error en lookup API:", error)
    return new Response(
      JSON.stringify({ error: "Error interno del servidor al consultar boletos." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
