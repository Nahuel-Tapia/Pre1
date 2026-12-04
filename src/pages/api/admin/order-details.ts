import type { APIRoute } from "astro"
import { db, initDB } from "@/lib/db"
import { verifyAdminRequest } from "@/lib/services/auth"

export const prerender = false

export const GET: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    await initDB()
    const url = new URL(request.url)
    const orderId = url.searchParams.get("orderId")

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: "ID de orden requerido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    // 1. Obtener datos de la orden
    const orderRes = await db.execute({
      sql: `SELECT 
              id, 
              buyer_name as buyerName, 
              buyer_email as buyerEmail, 
              buyer_dni as buyerDni, 
              buyer_phone as buyerPhone, 
              ticket_count as ticketCount, 
              total_amount as totalAmount, 
              status, 
              payment_method as paymentMethod, 
              mp_payment_id as mpPaymentId,
              selected_numbers as selectedNumbers,
              created_at as createdAt 
            FROM orders 
            WHERE id = ?`,
      args: [orderId],
    })

    if (orderRes.rows.length === 0) {
      return new Response(
        JSON.stringify({ error: "Orden no encontrada." }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      )
    }

    const order = orderRes.rows[0]

    // 2. Obtener lista de tickets asignados
    const ticketsRes = await db.execute({
      sql: "SELECT number, status FROM tickets WHERE order_id = ? ORDER BY CAST(number AS INTEGER) ASC",
      args: [orderId],
    })

    const tickets = ticketsRes.rows.map((r) => ({
      number: String(r.number),
      status: String(r.status),
    }))

    // 3. Verificar si existe comprobante adjunto (sin transferir el base64 pesado aquí)
    let receiptMeta: {
      hasReceipt: boolean
      mimeType: string
      fileName: string
      transferReference: string | null
      uploadedAt: number
    } | null = null

    try {
      const receiptRes = await db.execute({
        sql: "SELECT mime_type as mimeType, file_name as fileName, transfer_reference as transferReference, uploaded_at as uploadedAt FROM payment_receipts WHERE order_id = ? LIMIT 1",
        args: [orderId],
      })
      if (receiptRes.rows.length > 0) {
        const r = receiptRes.rows[0]
        receiptMeta = {
          hasReceipt: true,
          mimeType: String(r.mimeType),
          fileName: String(r.fileName),
          transferReference: r.transferReference ? String(r.transferReference) : null,
          uploadedAt: Number(r.uploadedAt || 0),
        }
      }
    } catch {
      // ignore if table not present yet
    }

    return new Response(
      JSON.stringify({
        success: true,
        order: {
          id: String(order.id),
          buyerName: String(order.buyerName),
          buyerEmail: String(order.buyerEmail),
          buyerDni: String(order.buyerDni),
          buyerPhone: String(order.buyerPhone),
          ticketCount: Number(order.ticketCount),
          totalAmount: Number(order.totalAmount),
          status: String(order.status),
          paymentMethod: String(order.paymentMethod),
          mpPaymentId: order.mpPaymentId ? String(order.mpPaymentId) : null,
          selectedNumbers: order.selectedNumbers ? String(order.selectedNumbers) : null,
          createdAt: Number(order.createdAt),
        },
        tickets,
        receiptMeta,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error obteniendo detalles de orden:", error)
    return new Response(
      JSON.stringify({ error: "Error interno del servidor al consultar la orden." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
