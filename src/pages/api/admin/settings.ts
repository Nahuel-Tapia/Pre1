import type { APIRoute } from "astro"
import { verifyAdminRequest, extractAdminIdentity } from "@/lib/services/auth"
import { logAdminAudit } from "@/lib/services/security"
import {
  getTicketPrice,
  setTicketPrice,
  getDrawDate,
  setDrawDate,
  getTicketCount,
  setTicketCount,
  getBankTransferConfig,
  setBankTransferConfig,
} from "@/lib/services/settings"

export const prerender = false

export const GET: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    const [price, drawDate, totalTickets, bankTransfer] = await Promise.all([
      getTicketPrice(),
      getDrawDate(),
      getTicketCount(),
      getBankTransferConfig(),
    ])
    return new Response(
      JSON.stringify({ success: true, ticketPrice: price, drawDate, totalTickets, bankTransfer }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error al obtener configuraciones:", error)
    return new Response(
      JSON.stringify({ error: "Error interno obteniendo configuraciones." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}

export const POST: APIRoute = async ({ request }) => {
  try {
    if (!verifyAdminRequest(request)) {
      return new Response(
        JSON.stringify({ error: "No autorizado. Sesión de administrador requerida." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    }

    const body = await request.json()
    const { ticketPrice, drawDate, totalTickets, bankTransfer } = body

    if (ticketPrice !== undefined) {
      const priceNum = Number(ticketPrice)
      if (isNaN(priceNum) || priceNum <= 0) {
        return new Response(
          JSON.stringify({ error: "El precio debe ser un número válido mayor a 0." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      await setTicketPrice(priceNum)
    }

    if (drawDate !== undefined) {
      if (!drawDate || isNaN(Date.parse(drawDate))) {
        return new Response(
          JSON.stringify({ error: "La fecha del sorteo ingresada no es válida." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      await setDrawDate(drawDate)
    }

    if (totalTickets !== undefined) {
      const countNum = Number(totalTickets)
      if (isNaN(countNum) || countNum <= 0) {
        return new Response(
          JSON.stringify({ error: "La cantidad de boletos debe ser un número válido mayor a 0." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      const countRes = await setTicketCount(countNum)
      if (!countRes.success) {
        return new Response(
          JSON.stringify({ error: countRes.error || "No se pudo actualizar la cantidad de boletos." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
    }

    if (bankTransfer && typeof bankTransfer === "object") {
      if (bankTransfer.enabled === false && bankTransfer.mercadoPagoEnabled === false) {
        return new Response(
          JSON.stringify({ error: "Debés dejar habilitado al menos un medio de pago (Transferencia o Mercado Pago)." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      if (
        bankTransfer.enabled !== false &&
        typeof bankTransfer.alias === "string" &&
        !bankTransfer.alias.trim() &&
        !String(bankTransfer.cbu || "").trim()
      ) {
        return new Response(
          JSON.stringify({ error: "Ingresá al menos un Alias o CBU/CVU para recibir transferencias." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      }
      await setBankTransferConfig({
        enabled: typeof bankTransfer.enabled === "boolean" ? bankTransfer.enabled : undefined,
        mercadoPagoEnabled:
          typeof bankTransfer.mercadoPagoEnabled === "boolean" ? bankTransfer.mercadoPagoEnabled : undefined,
        alias: typeof bankTransfer.alias === "string" ? bankTransfer.alias : undefined,
        cbu: typeof bankTransfer.cbu === "string" ? bankTransfer.cbu : undefined,
        accountHolder: typeof bankTransfer.accountHolder === "string" ? bankTransfer.accountHolder : undefined,
        bankName: typeof bankTransfer.bankName === "string" ? bankTransfer.bankName : undefined,
        cuit: typeof bankTransfer.cuit === "string" ? bankTransfer.cuit : undefined,
        instructions: typeof bankTransfer.instructions === "string" ? bankTransfer.instructions : undefined,
      })
    }

    const [updatedPrice, updatedDate, updatedCount, updatedBank] = await Promise.all([
      getTicketPrice(),
      getDrawDate(),
      getTicketCount(),
      getBankTransferConfig(),
    ])

    const actor = extractAdminIdentity(request)?.email || "admin"
    await logAdminAudit({
      action: "SETTINGS_UPDATED",
      actor,
      details: `Campos: ${Object.keys(body || {}).join(", ")} | Precio: ${updatedPrice} | Alias: ${updatedBank.alias} | MP: ${updatedBank.mercadoPagoEnabled}`,
      request,
    })

    return new Response(
      JSON.stringify({
        success: true,
        message: "Configuraciones actualizadas exitosamente.",
        ticketPrice: updatedPrice,
        drawDate: updatedDate,
        totalTickets: updatedCount,
        bankTransfer: updatedBank,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error("Error al guardar configuraciones:", error)
    return new Response(
      JSON.stringify({ error: "Error interno guardando configuraciones." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    )
  }
}
