import { db, initDB } from "@/lib/db"
import { raffle, getScheduledTicketPrice } from "@/data/raffle"
import { getAccessToken } from "@/lib/services/mercadopago"

const SETTINGS_TTL_MS = 30_000
const settingsCache = new Map<string, { value: string | null; expiresAt: number }>()

export async function getSetting(key: string, defaultValue: string): Promise<string> {
  const now = Date.now()
  const cached = settingsCache.get(key)
  if (cached && cached.expiresAt > now) {
    return cached.value !== null ? cached.value : defaultValue
  }

  await initDB()
  try {
    const res = await db.execute({
      sql: "SELECT value FROM settings WHERE key = ?",
      args: [key],
    })
    if (res.rows.length > 0 && res.rows[0].value !== undefined && res.rows[0].value !== null) {
      const val = String(res.rows[0].value)
      settingsCache.set(key, { value: val, expiresAt: now + SETTINGS_TTL_MS })
      return val
    }
    settingsCache.set(key, { value: null, expiresAt: now + SETTINGS_TTL_MS })
  } catch (error) {
    console.error(`Error reading setting '${key}':`, error)
  }
  return defaultValue
}

export async function setSetting(key: string, value: string): Promise<boolean> {
  await initDB()
  try {
    const now = Date.now()
    await db.execute({
      sql: `
        INSERT INTO settings (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          updated_at = excluded.updated_at
      `,
      args: [key, value, now],
    })
    settingsCache.set(key, { value, expiresAt: now + SETTINGS_TTL_MS })
    return true
  } catch (error) {
    console.error(`Error saving setting '${key}':`, error)
    return false
  }
}

export async function getTicketPrice(): Promise<number> {
  const scheduled = getScheduledTicketPrice()
  const priceStr = await getSetting("ticket_price", String(scheduled))
  const parsed = Number(priceStr)
  return isNaN(parsed) || parsed <= 0 ? scheduled : parsed
}

export async function setTicketPrice(price: number): Promise<boolean> {
  if (price <= 0) return false
  return await setSetting("ticket_price", String(price))
}

export async function getDrawDate(): Promise<string> {
  return await getSetting("draw_date", raffle.drawDate)
}

export function formatDrawDateDisplay(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    const weekday = d.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", weekday: "long" })
    const day = d.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric" })
    const month = d.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", month: "long" })
    const year = d.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric" })
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
    return `${cap(weekday)} ${day} de ${cap(month)} de ${year}`
  } catch {
    return dateStr
  }
}

export async function setDrawDate(dateStr: string): Promise<boolean> {
  if (!dateStr || isNaN(Date.parse(dateStr))) return false
  return await setSetting("draw_date", dateStr)
}

export async function getTicketCount(): Promise<number> {
  const defaultCount = String(raffle.totalNumbers || 2000)
  const countStr = await getSetting("total_tickets", defaultCount)
  const parsed = Number(countStr)
  return isNaN(parsed) || parsed <= 0 ? raffle.totalNumbers || 2000 : parsed
}

export async function setTicketCount(newCount: number): Promise<{ success: boolean; error?: string }> {
  if (newCount <= 0 || newCount > 9999) {
    return { success: false, error: "La cantidad de números debe ser entre 1 y 9999." }
  }

  await initDB()
  const now = Date.now()

  const res = await db.execute("SELECT COUNT(*) as total FROM tickets")
  const currentTotal = Number(res.rows[0]?.total || 0)

  if (newCount > currentTotal) {
    const padLen = newCount > 999 ? 4 : 3
    const chunkSize = 400
    for (let start = currentTotal + 1; start <= newCount; start += chunkSize) {
      const end = Math.min(newCount, start + chunkSize - 1)
      const statements = []
      for (let i = start; i <= end; i++) {
        const numStr = String(i).padStart(padLen, "0")
        statements.push({
          sql: "INSERT OR IGNORE INTO tickets (number, status, order_id, reserved_until, updated_at) VALUES (?, 'available', NULL, NULL, ?)",
          args: [numStr, now],
        })
      }
      if (statements.length > 0) {
        await db.batch(statements, "write")
      }
    }
  } else if (newCount < currentTotal) {
    const checkOccupied = await db.execute({
      sql: "SELECT number FROM tickets WHERE CAST(number AS INTEGER) > ? AND status != 'available'",
      args: [newCount],
    })

    if (checkOccupied.rows.length > 0) {
      const numbers = checkOccupied.rows.map((r) => String(r.number)).join(", ")
      return {
        success: false,
        error: `No se puede reducir el total a ${newCount} porque ya existen boletos vendidos o reservados superiores (Números: ${numbers}).`,
      }
    }

    await db.execute({
      sql: "DELETE FROM tickets WHERE CAST(number AS INTEGER) > ? AND status = 'available'",
      args: [newCount],
    })
  }

  await setSetting("total_tickets", String(newCount))
  return { success: true }
}

export interface BankTransferConfig {
  enabled: boolean
  mercadoPagoEnabled: boolean
  alias: string
  cbu: string
  accountHolder: string
  bankName: string
  cuit: string
  instructions: string
}

export async function getBankTransferConfig(): Promise<BankTransferConfig> {
  // Si nunca se guardó explícitamente en DB, activar Mercado Pago automáticamente si hay token configurado
  const defaultMpEnabled = getAccessToken() ? "true" : "false"
  const [enabled, mpEnabled, alias, cbu, accountHolder, bankName, cuit, instructions] = await Promise.all([
    getSetting("bank_transfer_enabled", "true"),
    getSetting("mercadopago_checkout_enabled", defaultMpEnabled),
    getSetting("bank_alias", "tiendahuazi1927"),
    getSetting("bank_cbu", "0000003100072189221026"),
    getSetting("bank_holder", "Huazihul San Juan Rugby Club"),
    getSetting("bank_name", "Cuenta Oficial Club Huazihul"),
    getSetting("bank_cuit", ""),
    getSetting(
      "bank_instructions",
      "Transferí el monto exacto al Alias o CVU indicado y adjuntá la captura o PDF del comprobante. Un administrador del club verificará la acreditación y confirmará tus números."
    ),
  ])

  return {
    enabled: enabled !== "false",
    mercadoPagoEnabled: mpEnabled === "true",
    alias: alias.trim(),
    cbu: cbu.trim(),
    accountHolder: accountHolder.trim(),
    bankName: bankName.trim(),
    cuit: cuit.trim(),
    instructions: instructions.trim(),
  }
}

export async function setBankTransferConfig(
  updates: Partial<BankTransferConfig>
): Promise<BankTransferConfig> {
  const ops: Promise<boolean>[] = []
  if (typeof updates.enabled === "boolean") {
    ops.push(setSetting("bank_transfer_enabled", updates.enabled ? "true" : "false"))
  }
  if (typeof updates.mercadoPagoEnabled === "boolean") {
    ops.push(setSetting("mercadopago_checkout_enabled", updates.mercadoPagoEnabled ? "true" : "false"))
  }
  if (typeof updates.alias === "string") {
    ops.push(setSetting("bank_alias", updates.alias.trim()))
  }
  if (typeof updates.cbu === "string") {
    ops.push(setSetting("bank_cbu", updates.cbu.trim()))
  }
  if (typeof updates.accountHolder === "string") {
    ops.push(setSetting("bank_holder", updates.accountHolder.trim()))
  }
  if (typeof updates.bankName === "string") {
    ops.push(setSetting("bank_name", updates.bankName.trim()))
  }
  if (typeof updates.cuit === "string") {
    ops.push(setSetting("bank_cuit", updates.cuit.trim()))
  }
  if (typeof updates.instructions === "string") {
    ops.push(setSetting("bank_instructions", updates.instructions.trim()))
  }
  if (ops.length > 0) {
    await Promise.all(ops)
  }
  return await getBankTransferConfig()
}
