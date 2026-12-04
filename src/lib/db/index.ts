import { createClient } from "@libsql/client"
import bcrypt from "bcryptjs"
import fs from "node:fs"
import path from "node:path"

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

const DEFAULT_ADMIN_EMAIL = (getEnv("ADMIN_EMAIL") || "admin@clubhuazihul.com").trim()
const DEFAULT_ADMIN_PASSWORD = (getEnv("ADMIN_PASSWORD") || "huazihul1927").trim()

async function syncDefaultAdmin() {
  const existingAdmin = await db.execute({
    sql: "SELECT id, email FROM admins WHERE id = ? OR email = ? LIMIT 1",
    args: ["admin-1", DEFAULT_ADMIN_EMAIL],
  })

  // Evita ejecutar bcrypt.hash (~150ms CPU) en cada cold start si el admin ya existe con el mismo email
  if (existingAdmin.rows.length > 0 && String(existingAdmin.rows[0].email) === DEFAULT_ADMIN_EMAIL && !getEnv("ADMIN_PASSWORD")) {
    return
  }

  const adminHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10)

  if (existingAdmin.rows.length > 0) {
    await db.execute({
      sql: `
        UPDATE admins
        SET id = ?, email = ?, password_hash = ?, created_at = ?
        WHERE id = ? OR email = ?
      `,
      args: ["admin-1", DEFAULT_ADMIN_EMAIL, adminHash, Date.now(), "admin-1", DEFAULT_ADMIN_EMAIL],
    })
    return
  }

  await db.execute({
    sql: "INSERT INTO admins (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
    args: ["admin-1", DEFAULT_ADMIN_EMAIL, adminHash, Date.now()],
  })
}

const tursoUrl = getEnv("TURSO_DATABASE_URL")?.trim()
const authToken = getEnv("TURSO_AUTH_TOKEN")?.trim()
const isVercel = Boolean(getEnv("VERCEL") || process.env?.VERCEL)

let localDbFile = path.resolve(process.cwd(), "data", "sorteo.db")
if (!tursoUrl) {
  if (isVercel) {
    localDbFile = "/tmp/sorteo.db"
  } else {
    try {
      const dbDir = path.resolve(process.cwd(), "data")
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true })
      }
    } catch {
      localDbFile = "/tmp/sorteo.db"
    }
  }
}

const url = tursoUrl || `file:${localDbFile}`

export const db = createClient({
  url,
  authToken,
})

let isInitialized = false
let initPromise: Promise<void> | null = null

export async function initDB() {
  if (isInitialized) return
  if (initPromise) return initPromise

  initPromise = (async () => {
  try {
    // 1. Crear tablas e índices en un único batch para acelerar cold starts
    await db.batch(
      [
        `CREATE TABLE IF NOT EXISTS admins (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          buyer_name TEXT NOT NULL,
          buyer_email TEXT NOT NULL,
          buyer_dni TEXT NOT NULL,
          buyer_phone TEXT NOT NULL,
          ticket_count INTEGER NOT NULL,
          total_amount REAL NOT NULL,
          status TEXT NOT NULL,
          payment_method TEXT NOT NULL,
          mp_payment_id TEXT,
          selected_numbers TEXT,
          created_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS tickets (
          number TEXT PRIMARY KEY,
          status TEXT NOT NULL,
          order_id TEXT,
          session_id TEXT,
          reserved_until INTEGER,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (order_id) REFERENCES orders(id)
        );`,
        `CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS payment_receipts (
          order_id TEXT PRIMARY KEY,
          mime_type TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_data TEXT NOT NULL,
          transfer_reference TEXT,
          uploaded_at INTEGER NOT NULL,
          FOREIGN KEY (order_id) REFERENCES orders(id)
        );`,
        `CREATE TABLE IF NOT EXISTS rate_limits (
          key TEXT PRIMARY KEY,
          count INTEGER NOT NULL,
          reset_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS admin_audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          action TEXT NOT NULL,
          actor TEXT,
          target_id TEXT,
          details TEXT,
          ip TEXT,
          created_at INTEGER NOT NULL
        );`,
        `CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);`,
        `CREATE INDEX IF NOT EXISTS idx_tickets_session_status ON tickets(session_id, status);`,
        `CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(order_id);`,
        `CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);`,
        `CREATE INDEX IF NOT EXISTS idx_orders_buyer_dni ON orders(buyer_dni);`,
        `CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(created_at);`,
      ],
      "write"
    )

    try {
      await db.execute("ALTER TABLE orders ADD COLUMN mp_payment_id TEXT;")
    } catch { /* ignore */ }

    try {
      await db.execute("ALTER TABLE orders ADD COLUMN selected_numbers TEXT;")
    } catch { /* ignore */ }

    await syncDefaultAdmin()

    // 5. Seed de 2000 Tickets (0001 a 2000) y órdenes demo si la tabla está vacía
    const ticketCheck = await db.execute("SELECT COUNT(*) as count FROM tickets")
    const existingTicketCount = Number(ticketCheck.rows[0].count)

    if (existingTicketCount === 0) {
      const now = Date.now()
      const totalSeed = 2000
      const chunkSize = 400

      for (let start = 1; start <= totalSeed; start += chunkSize) {
        const end = Math.min(totalSeed, start + chunkSize - 1)
        const batchStatements = []
        for (let j = start; j <= end; j++) {
          const numStr = String(j).padStart(4, "0")
          batchStatements.push({
            sql: "INSERT OR IGNORE INTO tickets (number, status, order_id, reserved_until, updated_at) VALUES (?, 'available', NULL, NULL, ?)",
            args: [numStr, now],
          })
        }
        await db.batch(batchStatements, "write")
      }

      // Solo precargar órdenes demo en entorno sin Turso ni Mercado Pago real (o si ENABLE_DEMO_SEED=true)
      const hasProductionConfig = Boolean(getEnv("TURSO_DATABASE_URL") || getEnv("MERCADOPAGO_ACCESS_TOKEN"))
      const shouldSeedDemoOrders =
        getEnv("ENABLE_DEMO_SEED") === "true" || (!hasProductionConfig && getEnv("ENABLE_DEMO_SEED") !== "false")

      if (shouldSeedDemoOrders) {
        // Órdenes de demostración de socios de Club Huazihul ($150.000 c/u)
        const demoOrders = [
          {
            id: "ORD-HUA-001",
            name: "Martín Gómez (Socio Vitalicio)",
            email: "martin.gomez@sanjuan.com",
            dni: "28450112",
            phone: "2644123456",
            numbers: ["0007", "0014", "0027", "0099"],
            amount: 600000,
            method: "mercadopago",
            status: "approved",
          },
          {
            id: "ORD-HUA-002",
            name: "Lucía Fernández (Plantel Hockey)",
            email: "lucia.hockey@huazihul.com",
            dni: "36912340",
            phone: "2645234567",
            numbers: ["0010", "0015", "0022"],
            amount: 450000,
            method: "mercadopago",
            status: "approved",
          },
          {
            id: "ORD-HUA-003",
            name: "Facundo Quiroga (Primera Rugby)",
            email: "facu.quiroga@sanjuan.com",
            dni: "39112233",
            phone: "2645889900",
            numbers: ["0001", "0005", "0019", "0033", "0045"],
            amount: 750000,
            method: "efectivo",
            status: "approved",
          },
          {
            id: "ORD-HUA-004",
            name: "Familia Rodríguez (Rugby Infantil M10)",
            email: "rodriguez.familia@gmail.com",
            dni: "31220445",
            phone: "2644990011",
            numbers: ["0050", "0077", "0127"],
            amount: 450000,
            method: "mercadopago",
            status: "approved",
          },
        ]

        const orderStatements = []
        for (const ord of demoOrders) {
          orderStatements.push({
            sql: `INSERT INTO orders (id, buyer_name, buyer_email, buyer_dni, buyer_phone, ticket_count, total_amount, status, payment_method, selected_numbers, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              ord.id,
              ord.name,
              ord.email,
              ord.dni,
              ord.phone,
              ord.numbers.length,
              ord.amount,
              ord.status,
              ord.method,
              JSON.stringify(ord.numbers),
              now - 3600000,
            ],
          })

          for (const num of ord.numbers) {
            orderStatements.push({
              sql: "UPDATE tickets SET status = 'paid', order_id = ?, updated_at = ? WHERE number = ?",
              args: [ord.id, now, num],
            })
          }
        }

        await db.batch(orderStatements, "write")
      }
    } else if (existingTicketCount === 200) {
      // Migración automática desde el esquema anterior de 200 números (3 dígitos) a 2000 números (4 dígitos)
      const customTotalSetting = await db.execute({
        sql: "SELECT value FROM settings WHERE key = 'total_tickets' LIMIT 1",
        args: [],
      })
      if (customTotalSetting.rows.length === 0) {
        const now = Date.now()
        // 1. Pad existing 3-digit numbers to 4 digits
        const existingRows = await db.execute("SELECT number FROM tickets WHERE length(number) = 3")
        if (existingRows.rows.length > 0) {
          const padStmts = existingRows.rows.map((r) => ({
            sql: "UPDATE tickets SET number = ? WHERE number = ?",
            args: [String(r.number).padStart(4, "0"), String(r.number)],
          }))
          await db.batch(padStmts, "write")
        }
        // 2. Pad selected_numbers in existing orders & sync demo totals if needed
        const existingOrders = await db.execute("SELECT id, selected_numbers, total_amount, ticket_count FROM orders")
        const orderFixStmts = []
        for (const o of existingOrders.rows) {
          let newSelected = o.selected_numbers ? String(o.selected_numbers) : null
          if (newSelected) {
            try {
              const arr = JSON.parse(newSelected)
              if (Array.isArray(arr)) {
                newSelected = JSON.stringify(arr.map((n: any) => String(n).padStart(4, "0")))
              }
            } catch { /* ignore */ }
          }
          const isDemoOrder = String(o.id).startsWith("ORD-HUA-")
          const newAmount = isDemoOrder ? Number(o.ticket_count) * 150000 : Number(o.total_amount)
          orderFixStmts.push({
            sql: "UPDATE orders SET selected_numbers = ?, total_amount = ? WHERE id = ?",
            args: [newSelected, newAmount, String(o.id)],
          })
        }
        if (orderFixStmts.length > 0) {
          await db.batch(orderFixStmts, "write")
        }
        // 3. Insert tickets 0201 to 2000 in 400-row chunks
        const chunkSize = 400
        for (let start = 201; start <= 2000; start += chunkSize) {
          const end = Math.min(2000, start + chunkSize - 1)
          const stmts = []
          for (let j = start; j <= end; j++) {
            stmts.push({
              sql: "INSERT OR IGNORE INTO tickets (number, status, order_id, reserved_until, updated_at) VALUES (?, 'available', NULL, NULL, ?)",
              args: [String(j).padStart(4, "0"), now],
            })
          }
          await db.batch(stmts, "write")
        }
      }
    }

    isInitialized = true
  } catch (error) {
    initPromise = null
    console.error("Error al inicializar la base de datos:", error)
  }
  })()

  return initPromise
}
