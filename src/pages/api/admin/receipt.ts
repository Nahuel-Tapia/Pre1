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
    const orderId = url.searchParams.get("orderId")?.trim()

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: "ID de orden requerido." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    }

    const res = await db.execute({
      sql: `SELECT order_id as orderId, mime_type as mimeType, file_name as fileName, file_data as fileData, transfer_reference as transferReference, uploaded_at as uploadedAt
            FROM payment_receipts
            WHERE order_id = ?
            LIMIT 1`,
      args: [orderId],
    })

    if (res.rows.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "No hay comprobante adjunto para esta orden." }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      )
    }

    const row = res.rows[0]
    return new Response(
      JSON.stringify({
        success: true,
        receipt: {
          orderId: String(row.orderId),
          mimeType: String(row.mimeType),
          fileName: String(row.fileName),
          fileData: String(row.fileData),
          transferReference: row.transferReference ? String(row.transferReference) : null,
          uploadedAt: Number(row.uploadedAt || 0),
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
    )
  } catch (error) {
    console.error("Error obteniendo comprobante en admin:", error)
    return new Response(
      JSON.stringify({ error: "Error interno al obtener comprobante." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
