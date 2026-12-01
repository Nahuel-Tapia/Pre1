import type { APIRoute } from "astro"
import { db, initDB } from "@/lib/db"
import { cleanupExpiredReservations } from "@/lib/services/tickets"
import { verifyAdminRequest } from "@/lib/services/auth"
import { getPaymentGatewayMode } from "@/lib/services/mercadopago"
import { getEmailProviderStatus } from "@/lib/services/email"

export const prerender = false

function hasTursoConfigured(): boolean {
  try {
    if ((import.meta as any).env?.TURSO_DATABASE_URL) return true
  } catch { /* ignore */ }
  return Boolean(typeof process !== "undefined" && process.env?.TURSO_DATABASE_URL)
}

export const GET: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    await initDB()
    await cleanupExpiredReservations()

    // 1. Conteo de tickets por estado
    const ticketsCountRes = await db.execute(`
      SELECT 
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reserved,
        SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) as paid,
        COUNT(*) as total
      FROM tickets
    `)

    const ticketStats = ticketsCountRes.rows[0]

    // 2. Total Recaudado desde las órdenes aprobadas (con discriminación Efectivo vs. Digital)
    const revenueRes = await db.execute(`
      SELECT 
        SUM(total_amount) as totalRevenue,
        COUNT(*) as approvedOrders,
        SUM(CASE WHEN payment_method = 'efectivo' THEN total_amount ELSE 0 END) as cashRevenue,
        SUM(CASE WHEN payment_method != 'efectivo' THEN total_amount ELSE 0 END) as digitalRevenue,
        SUM(CASE WHEN payment_method = 'efectivo' THEN 1 ELSE 0 END) as cashOrders,
        SUM(CASE WHEN payment_method != 'efectivo' THEN 1 ELSE 0 END) as digitalOrders
      FROM orders
      WHERE status = 'approved'
    `)

    const revenueStats = revenueRes.rows[0]

    // 3. Historial completo de órdenes registradas con sus números asignados
    const recentOrdersRes = await db.execute(`
      SELECT 
        o.id, 
        o.buyer_name as buyerName, 
        o.buyer_email as buyerEmail, 
        o.buyer_dni as buyerDni,
        o.buyer_phone as buyerPhone,
        o.ticket_count as ticketCount, 
        o.total_amount as totalAmount, 
        o.status, 
        o.payment_method as paymentMethod, 
        o.mp_payment_id as mpPaymentId,
        o.selected_numbers as selectedNumbers,
        o.created_at as createdAt,
        GROUP_CONCAT(t.number, ',') as ticketNumbers
      FROM orders o
      LEFT JOIN tickets t ON t.order_id = o.id
      GROUP BY o.id
      ORDER BY o.created_at DESC
    `)

    const ordersWithTickets = recentOrdersRes.rows.map((r) => ({
      id: String(r.id),
      buyerName: String(r.buyerName || ""),
      buyerEmail: String(r.buyerEmail || ""),
      buyerDni: String(r.buyerDni || ""),
      buyerPhone: String(r.buyerPhone || ""),
      ticketCount: Number(r.ticketCount || 0),
      totalAmount: Number(r.totalAmount || 0),
      status: String(r.status || ""),
      paymentMethod: String(r.paymentMethod || ""),
      mpPaymentId: r.mpPaymentId ? String(r.mpPaymentId) : null,
      selectedNumbers: r.selectedNumbers ? String(r.selectedNumbers) : null,
      createdAt: Number(r.createdAt || 0),
      tickets: r.ticketNumbers
        ? String(r.ticketNumbers)
            .split(",")
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        : [],
    }))

    const paymentGateway = getPaymentGatewayMode()
    const emailProvider = getEmailProviderStatus()
    const tursoConnected = hasTursoConfigured()

    return new Response(
      JSON.stringify({
        success: true,
        metrics: {
          availableTickets: Number(ticketStats.available || 0),
          reservedTickets: Number(ticketStats.reserved || 0),
          paidTickets: Number(ticketStats.paid || 0),
          totalTickets: Number(ticketStats.total || 0),
          totalRevenue: Number(revenueStats.totalRevenue || 0),
          approvedOrders: Number(revenueStats.approvedOrders || 0),
          cashRevenue: Number(revenueStats.cashRevenue || 0),
          digitalRevenue: Number(revenueStats.digitalRevenue || 0),
          cashOrders: Number(revenueStats.cashOrders || 0),
          digitalOrders: Number(revenueStats.digitalOrders || 0),
        },
        integrations: {
          database: tursoConnected ? "turso" : "sqlite_local",
          payments: paymentGateway.mode,
          email: emailProvider.provider,
        },
        recentOrders: ordersWithTickets,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error en admin metrics:", error)
    return new Response(
      JSON.stringify({ error: "Error interno al consultar métricas." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
