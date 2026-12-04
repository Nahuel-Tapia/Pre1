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

    // Protección de producción: impedir el reseteo si existen boletos pagados o transferencias pendientes de revisión
    const paidCheck = await db.execute("SELECT COUNT(*) as paidCount FROM tickets WHERE status = 'paid'")
    const paidCount = Number(paidCheck.rows[0]?.paidCount || 0)
    const reviewCheck = await db.execute("SELECT COUNT(*) as reviewCount FROM orders WHERE status = 'pending_review'")
    const reviewCount = Number(reviewCheck.rows[0]?.reviewCount || 0)

    if (paidCount > 0 || reviewCount > 0) {
      return new Response(
        JSON.stringify({
          error: `Operación bloqueada por seguridad: existen ${paidCount} boleto(s) vendidos y ${reviewCount} transferencia(s) en verificación. No se permite resetear la base de datos con operaciones activas.`,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    }

    console.log("🧹 Reseteando base de datos por solicitud admin...")

    // 1. Desvincular boletos y borrar comprobantes primero (para evitar violaciones de Foreign Key)
    await db.execute("UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL;")
    await db.execute("DELETE FROM payment_receipts;")
    // 2. Eliminar órdenes
    await db.execute("DELETE FROM orders;")

    console.log("✨ Base de datos reseteada con éxito (boletos nuevamente disponibles).")

    return new Response(
      JSON.stringify({
        success: true,
        message: "Base de datos reseteada exitosamente. Todos los boletos están nuevamente disponibles.",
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
