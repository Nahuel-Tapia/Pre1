import type { MercadoPagoPaymentStatus } from "@/lib/services/mercadopago"
import { approveOrderAndTickets, rejectOrderAndReleaseTickets } from "@/lib/services/tickets"
import { db, initDB } from "@/lib/db"

const rejectedStatuses = new Set(["rejected", "cancelled", "refunded", "charged_back"])

export type PaymentProcessingResult = "approved" | "rejected" | "pending" | "ignored"

export async function processMercadoPagoPaymentStatus(
  payment: MercadoPagoPaymentStatus
): Promise<PaymentProcessingResult> {
  if (!payment.orderId || !payment.status) {
    console.warn(`[PaymentProcessing] Ignorado: falta orderId o status en pago #${payment.id}`)
    return "ignored"
  }

  if (payment.status === "approved") {
    // Validación de integridad de monto y moneda contra la orden registrada en DB
    if (payment.currencyId && payment.currencyId !== "ARS") {
      console.error(
        `🚨 [PaymentProcessing] Moneda inválida ('${payment.currencyId}') para orden ${payment.orderId} (pago #${payment.id}).`
      )
      return "ignored"
    }

    if (typeof payment.transactionAmount === "number") {
      await initDB()
      const orderRes = await db.execute({
        sql: "SELECT total_amount FROM orders WHERE id = ? LIMIT 1",
        args: [payment.orderId],
      })
      if (orderRes.rows.length === 0) {
        console.warn(`[PaymentProcessing] Orden ${payment.orderId} no encontrada en DB.`)
        return "ignored"
      }
      const expectedTotal = Number(orderRes.rows[0].total_amount || 0)
      if (expectedTotal > 0 && payment.transactionAmount + 1 < expectedTotal) {
        console.error(
          `🚨 [PaymentProcessing] Monto pagado ($${payment.transactionAmount}) menor al esperado ($${expectedTotal}) para orden ${payment.orderId} (pago #${payment.id}).`
        )
        return "ignored"
      }
    }

    console.log(`[PaymentProcessing] Intentando aprobar orden ${payment.orderId}...`)
    const res = await approveOrderAndTickets(payment.orderId, payment.id, { ignoreExpiration: true })
    console.log(`[PaymentProcessing] Resultado de aprobación: ${res.success ? "EXITO" : `FALLO (${res.reason})`}`)
    return res.success ? "approved" : "rejected"
  }

  if (rejectedStatuses.has(payment.status)) {
    console.log(`[PaymentProcessing] Intentando rechazar orden ${payment.orderId}...`)
    const rejected = await rejectOrderAndReleaseTickets(payment.orderId, payment.id)
    console.log(`[PaymentProcessing] Resultado de rechazo: ${rejected ? "EXITO" : "IGNORADO (orden no encontrada/ya procesada)"}`)
    return rejected ? "rejected" : "ignored"
  }

  if (payment.status === "pending" || payment.status === "in_process" || payment.status === "authorized") {
    console.log(`[PaymentProcessing] Pago #${payment.id} en estado '${payment.status}' para orden ${payment.orderId}. Esperando confirmación definitiva.`)
    return "pending"
  }

  console.log(`[PaymentProcessing] Ignorado: status no manejado ('${payment.status}') para orden ${payment.orderId}`)
  return "ignored"
}
