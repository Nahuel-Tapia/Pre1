import type { APIRoute } from "astro"
import { approveOrderAndTickets, rejectOrderAndReleaseTickets } from "@/lib/services/tickets"
import { getPaymentGatewayMode } from "@/lib/services/mercadopago"

export const prerender = false

function isDemoModeAllowed(): boolean {
  const gateway = getPaymentGatewayMode()
  return !gateway.configured && gateway.mode === "demo"
}

export const GET: APIRoute = async ({ request, redirect }) => {
  if (!isDemoModeAllowed()) {
    return new Response(
      JSON.stringify({ error: "Simulador deshabilitado: Mercado Pago está configurado en modo real." }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    )
  }

  try {
    const url = new URL(request.url)
    const orderId = url.searchParams.get("orderId")

    if (orderId) {
      const paymentId = `SIM-APPROVED-${Date.now()}`
      const res = await approveOrderAndTickets(orderId, paymentId)
      if (!res.success) {
        return redirect(`/pago-rechazado?orderId=${orderId}&reason=${res.expired ? "expired" : "failed"}`, 302)
      }
      return redirect(`/confirmacion?orderId=${orderId}`, 302)
    }

    return redirect("/participar", 302)
  } catch (error) {
    console.error("Error en GET /api/simulate-payment:", error)
    return redirect("/participar", 302)
  }
}

export const POST: APIRoute = async ({ request }) => {
  if (!isDemoModeAllowed()) {
    return new Response(
      JSON.stringify({ error: "Simulador deshabilitado: Mercado Pago está configurado en modo real." }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    )
  }

  try {
    const body = await request.json()
    const { orderId, status } = body

    if (!orderId) {
      return new Response(JSON.stringify({ error: "ID de orden requerido" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })
    }

    const paymentStatus = status === "rejected" ? "rejected" : "approved"
    const paymentId = `SIM-${paymentStatus.toUpperCase()}-${Date.now()}`

    let res: { success: boolean; expired?: boolean; reason?: string } = { success: false }

    if (paymentStatus === "rejected") {
      const rejected = await rejectOrderAndReleaseTickets(String(orderId), paymentId)
      res = { success: rejected }
    } else {
      res = await approveOrderAndTickets(String(orderId), paymentId)
    }

    if (!res.success) {
      return new Response(
        JSON.stringify({ error: res.reason || "No se encontro la orden especificada o ya expiro la reserva." }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      )
    }

    return new Response(
      JSON.stringify({
        success: true,
        status: paymentStatus,
        message:
          paymentStatus === "rejected"
            ? "Pago rechazado simulado. Los boletos volvieron a estar disponibles."
            : "Pago auto-aprobado exitosamente. Boletos pasaron a estado paid.",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error en POST /api/simulate-payment:", error)
    return new Response(JSON.stringify({ error: "Error interno al simular pago." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
}
