import { MercadoPagoConfig, Preference, Payment } from "mercadopago"
import { raffle } from "@/data/raffle"

function getEnv(key: string): string | undefined {
  try {
    const metaVal = (import.meta as any).env?.[key]
    if (metaVal) return String(metaVal)
  } catch { /* ignorar */ }

  if (typeof process !== "undefined" && process.env?.[key]) {
    return process.env[key]
  }
  return undefined
}

export function getAccessToken(): string {
  return getEnv("MERCADOPAGO_ACCESS_TOKEN") || ""
}

export function getPaymentGatewayMode(): {
  mode: "production" | "sandbox" | "demo"
  configured: boolean
} {
  const token = getAccessToken()
  if (!token) return { mode: "demo", configured: false }
  if (token.startsWith("TEST-")) return { mode: "sandbox", configured: true }
  return { mode: "production", configured: true }
}

function getMPClient(): { client: MercadoPagoConfig | null; token: string } {
  const token = getAccessToken()
  console.log(`🔑 Mercado Pago Token: ${token ? `${token.substring(0, 10)}... (${token.length} chars)` : "❌ NO ENCONTRADO (Modo Demo)"}`)
  const client = token ? new MercadoPagoConfig({ accessToken: token }) : null
  return { client, token }
}

export interface CreatePreferenceParams {
  orderId: string
  ticketCount: number
  unitPrice: number
  totalAmount: number
  buyerName: string
  buyerEmail: string
  buyerDni: string
  buyerPhone: string
  baseUrl: string
}

export interface MercadoPagoPaymentStatus {
  id?: string
  orderId?: string
  status?: string
}

/**
 * Crea una Preferencia de Mercado Pago Checkout Pro optimizada para 100/100 Calidad de Integración.
 * Si MERCADOPAGO_ACCESS_TOKEN no está configurado, utiliza el simulador local/demo en el mismo host.
 */
export async function createMPPreference(params: CreatePreferenceParams): Promise<{
  initPoint: string
  preferenceId?: string
  isDemo: boolean
}> {
  const {
    orderId,
    ticketCount,
    unitPrice,
    buyerName,
    buyerEmail,
    buyerDni,
    buyerPhone,
    baseUrl,
  } = params

  const { client, token } = getMPClient()

  if (!client || !token) {
    console.log("ℹ️ MERCADOPAGO_ACCESS_TOKEN no configurado. Utilizando flujo de simulación demo.")
    return {
      initPoint: `${baseUrl}/api/simulate-payment?orderId=${orderId}`,
      isDemo: true,
    }
  }

  try {
    console.log(`🛒 Creando preferencia optimizada para orden ${orderId}: ${ticketCount} boletos x $${unitPrice}`)
    const preference = new Preference(client)

    const isLocalhost = baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")

    const nameParts = buyerName.trim().split(" ")
    const firstName = nameParts[0] || buyerName
    const lastName = nameParts.slice(1).join(" ") || buyerName

    const preferenceBody: any = {
      external_reference: orderId,
      statement_descriptor: "HUAZIHUL SORTEO",
      binary_mode: true,
      items: [
        {
          id: `boletos-${orderId}`,
          title: `${ticketCount} Bono${ticketCount > 1 ? "s" : ""} - ${raffle.title}`,
          description: `Bonos contribución para el sorteo solidario del ${raffle.prizeName} - ${raffle.brand}`,
          quantity: ticketCount,
          unit_price: unitPrice,
          currency_id: "ARS",
        },
      ],
      payer: {
        name: firstName,
        surname: lastName,
        email: buyerEmail,
        phone: {
          area_code: "264",
          number: buyerPhone,
        },
        identification: {
          type: "DNI",
          number: buyerDni,
        },
      },
    }

    // URL base pública para webhooks y retorno de Mercado Pago
    const configuredSiteUrl =
      getEnv("SITE_URL") ||
      getEnv("PUBLIC_SITE_URL") ||
      (getEnv("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${getEnv("VERCEL_PROJECT_PRODUCTION_URL")}` : undefined) ||
      (getEnv("VERCEL_URL") ? `https://${getEnv("VERCEL_URL")}` : undefined)

    const effectiveBaseUrl = isLocalhost && configuredSiteUrl ? configuredSiteUrl : baseUrl

    if (!effectiveBaseUrl.includes("localhost") && !effectiveBaseUrl.includes("127.0.0.1")) {
      preferenceBody.notification_url = `${effectiveBaseUrl}/api/webhooks/mercadopago`
    }

    preferenceBody.back_urls = {
      success: `${effectiveBaseUrl}/confirmacion?orderId=${orderId}`,
      failure: `${effectiveBaseUrl}/pago-rechazado?orderId=${orderId}`,
      pending: `${effectiveBaseUrl}/confirmacion?orderId=${orderId}`,
    }

    if (!effectiveBaseUrl.includes("localhost") && !effectiveBaseUrl.includes("127.0.0.1")) {
      preferenceBody.auto_return = "approved"
    }

    console.log("📤 Enviando preferencia a la API de Mercado Pago...")
    const response = await preference.create({ body: preferenceBody })

    const isTestToken = token.startsWith("TEST-")
    const initPoint = isTestToken
      ? (response.sandbox_init_point || response.init_point)
      : (response.init_point || response.sandbox_init_point)

    if (!initPoint) {
      console.error("❌ Mercado Pago no devolvió ninguna URL de pago.")
      return {
        initPoint: `${baseUrl}/api/simulate-payment?orderId=${orderId}`,
        isDemo: true,
      }
    }

    console.log(`✅ Preferencia 100% Calidad creada (${isTestToken ? "Sandbox" : "Producción"}): ${initPoint}`)

    return {
      initPoint,
      preferenceId: response.id,
      isDemo: false,
    }
  } catch (error: any) {
    console.error("❌ ERROR creando preferencia en Mercado Pago:", error?.message || error)
    return {
      initPoint: `${baseUrl}/api/simulate-payment?orderId=${orderId}`,
      isDemo: true,
    }
  }
}

/**
 * Consulta el estado de un pago directamente a la API de Mercado Pago usando el payment_id.
 */
export async function getMercadoPagoPaymentStatus(paymentId: string): Promise<MercadoPagoPaymentStatus> {
  const { client, token } = getMPClient()

  if (!client || !token) {
    return { id: paymentId, status: "approved" }
  }

  try {
    const payment = new Payment(client)
    const res = await payment.get({ id: paymentId })

    return {
      id: String(res.id),
      orderId: res.external_reference ? String(res.external_reference) : undefined,
      status: res.status ? String(res.status) : undefined,
    }
  } catch (error) {
    console.error(`Error consultando pago #${paymentId} en Mercado Pago:`, error)
    return { id: paymentId, status: undefined }
  }
}
