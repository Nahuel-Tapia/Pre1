import type { APIRoute } from "astro"
import {
  getMercadoPagoPaymentStatus,
  getAccessToken,
  isSandboxMode,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/services/mercadopago"
import { processMercadoPagoPaymentStatus } from "@/lib/services/payment-processing"

export const prerender = false

function getObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function getString(value: unknown): string | undefined {
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return getObject(await request.json())
  } catch {
    return {}
  }
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const token = getAccessToken()
    if (!token) {
      console.warn("📡 Webhook rechazado: MERCADOPAGO_ACCESS_TOKEN no está configurado.")
      return new Response(JSON.stringify({ error: "Mercado Pago no está configurado." }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    }

    const urlParams = new URL(request.url).searchParams
    const body = await readJsonBody(request)
    const dataObj = getObject(body.data)

    // Solo procesamos webhooks de tipo 'payment'
    const type = urlParams.get("type") || urlParams.get("topic") || getString(body.type) || getString(body.topic)
    if (type && type !== "payment") {
      console.log(`📡 Webhook ignorado (tipo: ${type})`)
      return new Response(JSON.stringify({ received: true, ignored: true, type }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }

    const queryDataId = urlParams.get("data.id") || urlParams.get("id") || undefined
    const targetPaymentId = queryDataId || getString(dataObj.id) || getString(body.id)

    // Verificar firma HMAC-SHA256 de Mercado Pago si MERCADOPAGO_WEBHOOK_SECRET está configurado
    const signatureCheck = verifyMercadoPagoWebhookSignature(request, queryDataId, targetPaymentId)
    if (!signatureCheck.valid) {
      console.warn(`🛡️ Webhook rechazado por firma inválida: ${signatureCheck.reason}`)
      return new Response(JSON.stringify({ error: "Firma de webhook inválida." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    }

    if (!targetPaymentId) {
      console.warn("📡 Webhook ignorado: falta payment id.")
      return new Response(JSON.stringify({ received: true, ignored: true, reason: "missing_payment_id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }

    // Jamás confiar en status/orderId del body entrante: consultar siempre la fuente autoritativa (API de Mercado Pago)
    const fetchedPayment = await getMercadoPagoPaymentStatus(targetPaymentId)
    if (!fetchedPayment.status || !fetchedPayment.orderId) {
      // Responder 200 ante notificaciones simuladas desde el panel de Mercado Pago (live_mode: false y pago inexistente)
      if (body.live_mode === false && (fetchedPayment.notFound || !isSandboxMode())) {
        console.log(`📡 Webhook de prueba (live_mode=false, id=${targetPaymentId}) validado correctamente.`)
        return new Response(
          JSON.stringify({ received: true, ignored: true, reason: "test_notification" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      }
      console.warn(`📡 No se pudo verificar el pago #${targetPaymentId} contra la API de Mercado Pago.`)
      return new Response(
        JSON.stringify({ error: "No se pudo consultar el pago en Mercado Pago." }),
        { status: 502, headers: { "Content-Type": "application/json" } }
      )
    }

    console.log(
      `📡 Webhook verificado -> Payment #${fetchedPayment.id || targetPaymentId} - Orden #${fetchedPayment.orderId} - Estado: ${fetchedPayment.status} - Monto: $${fetchedPayment.transactionAmount ?? "N/A"}`
    )

    const processed = await processMercadoPagoPaymentStatus(fetchedPayment)

    return new Response(JSON.stringify({ received: true, processed }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Error en Webhook MercadoPago:", error)
    return new Response(JSON.stringify({ error: "Error procesando webhook" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
}
