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

    const res = await db.execute(`
      SELECT 
        t.number as ticketNumber,
        o.id as orderId,
        o.buyer_name as buyerName,
        o.buyer_dni as buyerDni,
        o.buyer_email as buyerEmail,
        o.buyer_phone as buyerPhone,
        o.payment_method as paymentMethod,
        o.created_at as createdAt
      FROM tickets t
      INNER JOIN orders o ON t.order_id = o.id
      WHERE t.status = 'paid' AND o.status = 'approved'
      ORDER BY CAST(t.number AS INTEGER) ASC
    `)

    const csvEscape = (val: unknown) => {
      let str = String(val ?? "")
      // Protección anti CSV Formula Injection en Excel/LibreOffice (=, +, -, @, tab, CR)
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`
      }
      return `"${str.replaceAll('"', '""')}"`
    }
    let csvContent = "\uFEFFNumero_Boleto,Orden_ID,Nombre_Comprador,DNI,Email,Telefono,Metodo_Pago,Fecha_Compra\n"

    res.rows.forEach((r) => {
      const date = new Date(Number(r.createdAt)).toISOString().split("T")[0]
      const line = [
        csvEscape(r.ticketNumber),
        csvEscape(r.orderId),
        csvEscape(r.buyerName),
        csvEscape(r.buyerDni),
        csvEscape(r.buyerEmail),
        csvEscape(r.buyerPhone),
        csvEscape(r.paymentMethod),
        csvEscape(date),
      ].join(",") + "\n"
      csvContent += line
    })

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="lista_oficial_participantes_${Date.now()}.csv"`,
      },
    })
  } catch (error) {
    console.error("Error exportando CSV:", error)
    return new Response(JSON.stringify({ error: "Error generando archivo CSV." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
}
