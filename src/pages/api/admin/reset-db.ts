import type { APIRoute } from "astro"
import { db, initDB } from "@/lib/db"
import { verifyAdminRequest } from "@/lib/services/auth"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    await initDB()

    let body: { force?: boolean; confirm?: string } = {}
    try {
      body = await request.json()
    } catch {
      body = {}
    }

    const explicitForceConfirm = body.force === true && String(body.confirm || "").trim().toUpperCase() === "VACIAR"

    // Protección de producción: impedir el reseteo accidental si existen boletos pagados o transferencias pendientes
    const paidCheck = await db.execute("SELECT COUNT(*) as paidCount FROM tickets WHERE status = 'paid'")
    const paidCount = Number(paidCheck.rows[0]?.paidCount || 0)
    const reviewCheck = await db.execute("SELECT COUNT(*) as reviewCount FROM orders WHERE status = 'pending_review'")
    const reviewCount = Number(reviewCheck.rows[0]?.reviewCount || 0)

    if ((paidCount > 0 || reviewCount > 0) && !explicitForceConfirm) {
      return new Response(
        JSON.stringify({
          error: `Operación bloqueada por seguridad: existen ${paidCount} boleto(s) vendidos y ${reviewCount} transferencia(s) en verificación. Para vaciarla igualmente enviá confirmación explícita.`,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    }

    console.log("🧹 Vaciando base de datos por solicitud admin confirmada...")
    const now = Date.now()

    // 1. Desvincular boletos y borrar comprobantes primero (Foreign Key safe)
    await db.batch(
      [
        {
          sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ?",
          args: [now],
        },
        { sql: "DELETE FROM payment_receipts", args: [] },
        { sql: "DELETE FROM orders", args: [] },
        { sql: "DELETE FROM admin_audit_log", args: [] },
        { sql: "DELETE FROM rate_limits", args: [] },
      ],
      "write"
    )

    console.log("✨ Base de datos vaciada con éxito (todos los números nuevamente disponibles).")

    return new Response(
      JSON.stringify({
        success: true,
        message: "Base de datos vaciada exitosamente. Todas las órdenes de prueba fueron eliminadas y los 2.000 números están disponibles.",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error: any) {
    console.error("Error reseteando DB desde API admin:", error)
    return new Response(
      JSON.stringify({ error: error?.message || "Error interno al resetear la base de datos." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
