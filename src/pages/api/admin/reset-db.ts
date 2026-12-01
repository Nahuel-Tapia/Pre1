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

    // Protección de producción: impedir el reseteo si existen boletos pagados u órdenes aprobadas
    const paidCheck = await db.execute("SELECT COUNT(*) as paidCount FROM tickets WHERE status = 'paid'")
    const paidCount = Number(paidCheck.rows[0]?.paidCount || 0)

    if (paidCount > 0) {
      return new Response(
        JSON.stringify({
          error: `Operación bloqueada por seguridad: existen ${paidCount} boletos vendidos en producción. No se permite resetear la base de datos con ventas activas.`,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    }

    console.log("🧹 Reseteando base de datos por solicitud admin...")

    // 1. Desvincular boletos primero (para evitar violaciones de clave foránea / Foreign Key constraint)
    await db.execute("UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL;")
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
