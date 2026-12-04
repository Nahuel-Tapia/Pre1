import { Resend } from "resend"
import nodemailer from "nodemailer"
import { raffle } from "@/data/raffle"
import { getDrawDate, formatDrawDateDisplay } from "@/lib/services/settings"

function getEnvVar(key: string): string | undefined {
  try {
    const metaVal = (import.meta as any).env?.[key]
    if (metaVal) return String(metaVal)
  } catch { /* ignorar */ }

  if (typeof process !== "undefined" && process.env?.[key]) {
    return process.env[key]
  }
  return undefined
}

export function getEmailProviderStatus(): {
  provider: "gmail" | "resend" | "demo"
  configured: boolean
} {
  if (getEnvVar("GMAIL_USER") && getEnvVar("GMAIL_APP_PASSWORD")) {
    return { provider: "gmail", configured: true }
  }
  if (getEnvVar("RESEND_API_KEY")) {
    return { provider: "resend", configured: true }
  }
  return { provider: "demo", configured: false }
}

function getGmailConfig() {
  const user = getEnvVar("GMAIL_USER")
  const pass = getEnvVar("GMAIL_APP_PASSWORD")
  if (user && pass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user,
        pass,
      },
    })
    const fromName = getEnvVar("GMAIL_FROM_NAME") || "Club Huazihul"
    return { transporter, from: `"${fromName}" <${user}>` }
  }
  return null
}

function getResendConfig(): { resend: Resend | null; from: string } {
  const key = getEnvVar("RESEND_API_KEY") || ""
  const from = getEnvVar("RESEND_FROM_EMAIL") || getEnvVar("MAIL_FROM") || "Club Huazihul <onboarding@resend.dev>"

  const resend = key ? new Resend(key) : null
  return { resend, from }
}

export interface EmailOrderDetails {
  orderId: string
  buyerName: string
  buyerEmail: string
  tickets: string[]
  ticketCount?: number
  totalAmount: number
}

interface SendEmailInput {
  to: string
  subject: string
  html: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
}

async function formatDrawDate(): Promise<string> {
  try {
    const raw = await getDrawDate()
    return formatDrawDateDisplay(raw)
  } catch {
    return new Date(raffle.drawDate).toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    })
  }
}

function formatAmount(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: raffle.currency,
    maximumFractionDigits: 0,
  }).format(value)
}

export interface SendEmailResult {
  success: boolean
  error?: string
}

async function sendEmail({ to, subject, html }: SendEmailInput): Promise<SendEmailResult> {
  // 1. Priorizar Gmail si se configuraron credenciales
  const gmailConfig = getGmailConfig()
  if (gmailConfig) {
    try {
      await gmailConfig.transporter.sendMail({
        from: gmailConfig.from,
        to,
        subject,
        html,
      })
      console.log(`[GMAIL SUCCESS] Enviado exitosamente a ${to} mediante Gmail SMTP`)
      return { success: true }
    } catch (error: any) {
      console.error("[GMAIL ERROR] Error enviando correo mediante Gmail SMTP:", error)
      const msg = String(error?.message || error)
      if (msg.includes("535") || msg.includes("Username and Password not accepted")) {
        return {
          success: false,
          error: "Gmail rechazó las credenciales. Asegurate de usar una 'Contraseña de Aplicación' de 16 letras generada en Google y que la verificación en 2 pasos esté activa.",
        }
      }
      return { success: false, error: `Error enviando por Gmail: ${msg}` }
    }
  }

  // 2. Fallback a Resend
  const { resend, from } = getResendConfig()

  if (!resend) {
    console.log(`[MAIL DEMO] No hay proveedor configurado (Gmail o Resend API Key). ${subject} -> ${to}`)
    return {
      success: false,
      error: "No se configuraron las variables GMAIL_USER / GMAIL_APP_PASSWORD ni RESEND_API_KEY en Vercel.",
    }
  }

  try {
    const res = await resend.emails.send({
      from,
      to,
      subject,
      html,
    })

    if (res.error) {
      console.error("[MAIL ERROR] Error devuelto por Resend API:", res.error)
      const resendMsg = String(res.error.message || "")
      if (resendMsg.includes("only send testing emails")) {
        return {
          success: false,
          error: "Resend (modo prueba) solo permite enviar correos a tu propia casilla registrada. Para enviar a cualquier cliente, configurá GMAIL_USER y GMAIL_APP_PASSWORD en Vercel.",
        }
      }
      return { success: false, error: `Error de Resend: ${resendMsg}` }
    }

    console.log(`[MAIL SUCCESS] Enviado exitosamente a ${to} (ID: ${res.data?.id})`)
    return { success: true }
  } catch (error: any) {
    console.error("[MAIL EXCEPTION] Excepción enviando correo:", error)
    return { success: false, error: String(error?.message || error) }
  }
}

function buildOrderSummary(details: EmailOrderDetails, drawDateLabel: string): string {
  const ticketsBadges = details.tickets
    .map(
      (number) =>
        `<span style="display:inline-block;background-color:#F9ECEC;color:#1E2532;border:1px solid #AE3B3B;font-weight:800;font-family:Arial,sans-serif;padding:6px 12px;margin:4px;border-radius:6px;font-size:14px;letter-spacing:1px;">#${escapeHtml(number)}</span>`
    )
    .join(" ")

  const count = details.tickets.length > 0 ? details.tickets.length : details.ticketCount || 0

  return `
    <div style="background-color:#F7F6F2;border-radius:12px;padding:20px;margin:24px 0;border:1px solid #E4E4E7;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr>
          <td style="padding:6px 0;color:#52525B;">Nro. de orden:</td>
          <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">#${escapeHtml(details.orderId)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#52525B;">Cantidad de bonos:</td>
          <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">${count}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#52525B;">Total colaborado:</td>
          <td style="padding:6px 0;text-align:right;font-weight:800;color:#AE3B3B;">${formatAmount(details.totalAmount)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#52525B;">Fecha del sorteo:</td>
          <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">${escapeHtml(drawDateLabel)}</td>
        </tr>
      </table>
    </div>
    ${
      details.tickets.length > 0
        ? `<div style="text-align:center;margin:32px 0;">
            <h3 style="color:#1E2532;font-size:16px;margin-bottom:12px;">Tus números asignados del sorteo solidario</h3>
            <div>${ticketsBadges}</div>
          </div>`
        : ""
    }
  `
}

function buildBaseEmail(title: string, body: string): string {
  return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${escapeHtml(title)}</title>
    </head>
    <body style="font-family:Arial,sans-serif;background-color:#F7F6F2;margin:0;padding:20px;color:#1E2532;">
      <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #E4E4E7;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
        <div style="background-color:#1E2532;border-bottom:4px solid #AE3B3B;color:#ffffff;padding:24px;text-align:center;">
          <h1 style="margin:0;font-size:22px;font-weight:800;letter-spacing:0.5px;">CLUB HUAZIHUL</h1>
          <p style="margin:4px 0 0;color:#F3C6C6;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;">Cacique desde 1927 · Reconstrucción por Inundaciones</p>
          <p style="margin:8px 0 0;color:#E4E4E7;font-size:14px;">${escapeHtml(title)}</p>
        </div>
        <div style="padding:32px;">
          ${body}
        </div>
      </div>
    </body>
    </html>
  `
}

function buildTicketEmailHTML(details: EmailOrderDetails, drawDateLabel: string): string {
  return buildBaseEmail(
    "Comprobante oficial de participación solidaria",
    `
      <h2 style="color:#1E2532;font-size:20px;margin-top:0;">¡Gracias por ayudar al Cacique, ${escapeHtml(details.buyerName)}!</h2>
      <p style="font-size:15px;line-height:1.5;color:#3F3F46;">
        Tu pago fue procesado exitosamente. Con tu bono contribución estás ayudando a reconstruir las canchas e instalaciones del <strong>Club Huazihul</strong> afectadas por las inundaciones y ya participás oficialmente del
        <strong>${escapeHtml(raffle.title)}</strong> por el <strong>1º Premio (${escapeHtml(raffle.prizeName)} ${raffle.prizeYear} 0km)</strong> y el <strong>2º y 3º Premio (2 Motos Eléctricas BIKE MOTO)</strong>.
      </p>
      ${buildOrderSummary(details, drawDateLabel)}
      <p style="font-size:13px;color:#71717A;text-align:center;margin-top:32px;border-top:1px solid #E4E4E7;padding-top:16px;">
        Guardá este correo electrónico como comprobante oficial de participación · Huazihul San Juan Rugby Club.
      </p>
    `
  )
}

function buildPaymentRejectedEmailHTML(details: EmailOrderDetails, drawDateLabel: string): string {
  const count = details.ticketCount || details.tickets.length
  const rows: string[] = [
    `<tr>
      <td style="padding:6px 0;color:#52525B;">Nro. de orden:</td>
      <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">#${escapeHtml(details.orderId)}</td>
    </tr>`,
  ]
  if (count > 0) {
    rows.push(`<tr>
      <td style="padding:6px 0;color:#52525B;">Bonos solicitados:</td>
      <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">${count}</td>
    </tr>`)
  }
  if (details.totalAmount > 0) {
    rows.push(`<tr>
      <td style="padding:6px 0;color:#52525B;">Monto de la orden:</td>
      <td style="padding:6px 0;text-align:right;font-weight:800;color:#AE3B3B;">${formatAmount(details.totalAmount)}</td>
    </tr>`)
  }
  rows.push(`<tr>
    <td style="padding:6px 0;color:#52525B;">Fecha del sorteo:</td>
    <td style="padding:6px 0;text-align:right;font-weight:700;color:#1E2532;">${escapeHtml(drawDateLabel)}</td>
  </tr>`)

  return buildBaseEmail(
    "Pago no confirmado",
    `
      <h2 style="color:#1E2532;font-size:20px;margin-top:0;">Hola, ${escapeHtml(details.buyerName)}</h2>
      <p style="font-size:15px;line-height:1.5;color:#3F3F46;">
        No pudimos confirmar el pago de la orden <strong>#${escapeHtml(details.orderId)}</strong>.
        Los números reservados volvieron a estar disponibles para otros colaboradores.
      </p>
      <div style="background-color:#F7F6F2;border-radius:12px;padding:20px;margin:24px 0;border:1px solid #E4E4E7;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          ${rows.join("")}
        </table>
      </div>
      <p style="font-size:13px;color:#71717A;text-align:center;margin-top:32px;border-top:1px solid #E4E4E7;padding-top:16px;">
        Si querés colaborar y participar, podés volver a elegir tus números e intentar el pago nuevamente.
      </p>
    `
  )
}

export async function sendOrderConfirmationEmail(details: EmailOrderDetails): Promise<SendEmailResult> {
  const drawDateLabel = await formatDrawDate()
  return sendEmail({
    to: details.buyerEmail,
    subject: `Tus números para ${raffle.title} - Orden #${details.orderId}`,
    html: buildTicketEmailHTML(details, drawDateLabel),
  })
}

export async function sendPaymentRejectedEmail(details: EmailOrderDetails): Promise<SendEmailResult> {
  const drawDateLabel = await formatDrawDate()
  return sendEmail({
    to: details.buyerEmail,
    subject: `Pago rechazado - Orden #${details.orderId}`,
    html: buildPaymentRejectedEmailHTML(details, drawDateLabel),
  })
}
