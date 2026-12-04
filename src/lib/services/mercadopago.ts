import crypto from "node:crypto"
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
  return (getEnv("MERCADOPAGO_ACCESS_TOKEN") || "").trim()
}

export function getWebhookSecret(): string {
  return (getEnv("MERCADOPAGO_WEBHOOK_SECRET") || "").trim()
}

export function isSandboxMode(): boolean {
  const explicitMode = (getEnv("MERCADOPAGO_MODE") || "").trim().toLowerCase()
  if (explicitMode === "sandbox" || explicitMode === "test") return true
  if (explicitMode === "production" || explicitMode === "prod") return false
  return getAccessToken().startsWith("TEST-")
}

export function getPaymentGatewayMode(): {
  mode: "production" | "sandbox" | "demo"
  configured: boolean
} {
  const token = getAccessToken()
  if (!token) return { mode: "demo", configured: false }
  if (isSandboxMode()) return { mode: "sandbox", configured: true }
  return { mode: "production", configured: true }
}

/**
 * Valida la firma HMAC-SHA256 del header `x-signature` enviada por Mercado Pago Webhooks.
 * Formato oficial: `ts=<timestamp>,v1=<hmac_hex>` sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
 */
export function verifyMercadoPagoWebhookSignature(
  request: Request,
  queryDataId?: string,
  fallbackDataId?: string
): { valid: boolean; skipped: boolean; reason?: string } {
  const secret = getWebhookSecret()
  if (!secret) {
    return { valid: true, skipped: true }
  }

  const xSignature = request.headers.get("x-signature") || ""
  const xRequestId = request.headers.get("x-request-id") || ""

  if (!xSignature) {
    return { valid: false, skipped: false, reason: "Falta header x-signature" }
  }

  let ts = ""
  let v1 = ""
  for (const part of xSignature.split(",")) {
    const [rawKey, rawVal] = part.split("=", 2)
    const key = rawKey?.trim()
    const val = rawVal?.trim()
    if (key === "ts" && val) ts = val
    if (key === "v1" && val) v1 = val
  }

  if (!ts || !v1) {
    return { valid: false, skipped: false, reason: "Formato inválido en x-signature" }
  }

  const checkManifest = (candidateId?: string): boolean => {
    const normalizedId = candidateId ? candidateId.toLowerCase() : ""
    const manifestParts: string[] = []
    if (normalizedId) manifestParts.push(`id:${normalizedId}`)
    if (xRequestId) manifestParts.push(`request-id:${xRequestId}`)
    manifestParts.push(`ts:${ts}`)
    const manifest = `${manifestParts.join(";")};`
    const expectedHash = crypto.createHmac("sha256", secret).update(manifest).digest("hex")

    const receivedBuf = Buffer.from(v1, "hex")
    const expectedBuf = Buffer.from(expectedHash, "hex")
    if (receivedBuf.length !== expectedBuf.length) return false
    return crypto.timingSafeEqual(receivedBuf, expectedBuf)
  }

  try {
    // 1. Verificar con el manifest oficial (data.id proveniente estrictamente de la query string; se omite si no viene)
    if (checkManifest(queryDataId)) {
      return { valid: true, skipped: false }
    }
    // 2. Fallback seguro por si MP envió el ID solo en el body
    if (fallbackDataId && fallbackDataId !== queryDataId && checkManifest(fallbackDataId)) {
      return { valid: true, skipped: false }
    }
    return { valid: false, skipped: false, reason: "Firma HMAC inválida" }
  } catch {
    return { valid: false, skipped: false, reason: "Error al decodificar firma" }
  }
}

function normalizeArgentinePhone(rawPhone: string): { area_code?: string; number: string } {
  let digits = rawPhone.replace(/\D/g, "")
  if (digits.startsWith("549") && digits.length >= 12) {
    digits = digits.slice(3)
  } else if (digits.startsWith("54") && digits.length >= 11) {
    digits = digits.slice(2)
  }
  if (digits.startsWith("0") && digits.length >= 10) {
    digits = digits.slice(1)
  }

  if (digits.length === 10) {
    if (digits.startsWith("11")) {
      return { area_code: "11", number: digits.slice(2) }
    }
    return { area_code: digits.slice(0, 3), number: digits.slice(3) }
  }

  return { number: digits }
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
  transactionAmount?: number
  currencyId?: string
  notFound?: boolean
}

/**
 * Crea una Preferencia de Mercado Pago Checkout Pro optimizada para 100/100 Calidad de Integración.
 * Si MERCADOPAGO_ACCESS_TOKEN no está configurado, utiliza el simulador local/demo en el mismo host.
 * Si MERCADOPAGO_ACCESS_TOKEN SÍ está configurado y falla la API, lanza error (jamás cae en modo demo).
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

  console.log(`🛒 Creando preferencia optimizada para orden ${orderId}: ${ticketCount} boletos x $${unitPrice}`)
  const preference = new Preference(client)

  const isLocalhost = baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")

  const nameParts = buyerName.trim().split(/\s+/)
  const firstName = nameParts[0] || buyerName
  const lastName = nameParts.slice(1).join(" ") || buyerName
  const parsedPhone = normalizeArgentinePhone(buyerPhone)
  const isSandbox = isSandboxMode()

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
  }

  // En producción enviamos todos los datos de payer para 100/100 calidad de integración.
  // En Sandbox, enviar email/DNI/teléfono de una persona real registrada en Mercado Pago provoca:
  // "Una de las partes con la que intentás hacer el pago es de prueba".
  if (!isSandbox) {
    preferenceBody.payer = {
      name: firstName,
      surname: lastName,
      email: buyerEmail,
      phone: parsedPhone,
      identification: {
        type: "DNI",
        number: buyerDni,
      },
    }
  } else if (buyerEmail.toLowerCase().endsWith("@testuser.com")) {
    preferenceBody.payer = {
      email: buyerEmail,
    }
  }

  // URL base pública para webhooks y retorno de Mercado Pago
  const configuredSiteUrl =
    getEnv("SITE_URL") ||
    getEnv("PUBLIC_SITE_URL") ||
    (getEnv("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${getEnv("VERCEL_PROJECT_PRODUCTION_URL")}` : undefined) ||
    (getEnv("VERCEL_URL") ? `https://${getEnv("VERCEL_URL")}` : undefined)

  const effectiveBaseUrl = (isLocalhost && configuredSiteUrl ? configuredSiteUrl : baseUrl).replace(/\/+$/, "")

  if (!effectiveBaseUrl.includes("localhost") && !effectiveBaseUrl.includes("127.0.0.1")) {
    preferenceBody.notification_url = `${effectiveBaseUrl}/api/webhooks/mercadopago?source_news=webhooks`
  }

  preferenceBody.back_urls = {
    success: `${effectiveBaseUrl}/confirmacion?orderId=${orderId}`,
    failure: `${effectiveBaseUrl}/pago-rechazado?orderId=${orderId}`,
    pending: `${effectiveBaseUrl}/pago-pendiente?orderId=${orderId}`,
  }

  if (!effectiveBaseUrl.includes("localhost") && !effectiveBaseUrl.includes("127.0.0.1")) {
    preferenceBody.auto_return = "approved"
  }

  console.log("📤 Enviando preferencia a la API de Mercado Pago...")
  const response = await preference.create({ body: preferenceBody })

  // En las credenciales de prueba modernas (APP_USR- de test_user), Mercado Pago depreca sandbox_init_point y usa init_point.
  // Solo los tokens legacy TEST- requieren sandbox_init_point.
  const useLegacySandboxUrl = token.startsWith("TEST-")
  const initPoint = useLegacySandboxUrl
    ? (response.sandbox_init_point || response.init_point)
    : (response.init_point || response.sandbox_init_point)

  if (!initPoint) {
    throw new Error("Mercado Pago no devolvió una URL de pago válida (init_point vacío).")
  }

  console.log(`✅ Preferencia 100% Calidad creada (${isSandbox ? "Sandbox" : "Producción"}): ${initPoint}`)

  return {
    initPoint,
    preferenceId: response.id,
    isDemo: false,
  }
}

/**
 * Consulta el estado de un pago directamente a la API de Mercado Pago usando el payment_id.
 */
export async function getMercadoPagoPaymentStatus(paymentId: string): Promise<MercadoPagoPaymentStatus> {
  const { client, token } = getMPClient()

  if (!client || !token) {
    return { id: paymentId, status: undefined }
  }

  try {
    const payment = new Payment(client)
    const res = await payment.get({ id: paymentId })

    return {
      id: String(res.id),
      orderId: res.external_reference ? String(res.external_reference) : undefined,
      status: res.status ? String(res.status) : undefined,
      transactionAmount: typeof res.transaction_amount === "number" ? res.transaction_amount : undefined,
      currencyId: res.currency_id ? String(res.currency_id) : undefined,
    }
  } catch (error: any) {
    const isNotFound = error?.status === 404 || error?.error === "not_found"
    console.error(`Error consultando pago #${paymentId} en Mercado Pago:`, error)
    return { id: paymentId, status: undefined, notFound: isNotFound }
  }
}
