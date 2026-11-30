import { createClient } from "@libsql/client"
import bcrypt from "bcryptjs"
import fs from "node:fs"
import path from "node:path"

const DEFAULT_ADMIN_EMAIL = "admin@clubhuazihul.com"
const DEFAULT_ADMIN_PASSWORD = "huazihul1927"

async function syncDefaultAdmin() {
  const adminHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10)
  const existingAdmin = await db.execute({
    sql: "SELECT id FROM admins WHERE id = ? OR email = ? LIMIT 1",
    args: ["admin-1", DEFAULT_ADMIN_EMAIL],
  })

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

const tursoUrl = getEnv("TURSO_DATABASE_URL")
const authToken = getEnv("TURSO_AUTH_TOKEN")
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

export async function initDB() {
  if (isInitialized) return
  try {
    // 1. Crear tabla de administradores
    await db.execute(`
      CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `)

    // 2. Crear tabla de órdenes
    await db.execute(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        buyer_name TEXT NOT NULL,
        buyer_email TEXT NOT NULL,
        buyer_dni TEXT NOT NULL,
        buyer_phone TEXT NOT NULL,
        ticket_count INTEGER NOT NULL,
        total_amount REAL NOT NULL,
        status TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `)

    try {
      await db.execute("ALTER TABLE orders ADD COLUMN mp_payment_id TEXT;")
    } catch { /* ignore */ }

    try {
      await db.execute("ALTER TABLE orders ADD COLUMN selected_numbers TEXT;")
    } catch { /* ignore */ }

    // 3. Crear tabla de tickets
    await db.execute(`
      CREATE TABLE IF NOT EXISTS tickets (
        number TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        order_id TEXT,
        session_id TEXT,
        reserved_until INTEGER,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id)
      );
    `)

    // 4. Crear tabla de configuraciones
    await db.execute(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `)

    await syncDefaultAdmin()

    // 5. Seed de 200 Tickets y órdenes demo si la tabla está vacía
    const ticketCheck = await db.execute("SELECT COUNT(*) as count FROM tickets")
    if (Number(ticketCheck.rows[0].count) === 0) {
      const now = Date.now()
      const statements = []

      for (let j = 1; j <= 200; j++) {
        const numStr = String(j).padStart(3, "0")
        statements.push({
          sql: "INSERT INTO tickets (number, status, order_id, reserved_until, updated_at) VALUES (?, 'available', NULL, NULL, ?)",
          args: [numStr, now],
        })
      }

      // Órdenes de demostración de socios de Club Huazihul
      const demoOrders = [
        {
          id: "ORD-HUA-001",
          name: "Martín Gómez (Socio Vitalicio)",
          email: "martin.gomez@sanjuan.com",
          dni: "28450112",
          phone: "2644123456",
          numbers: ["007", "014", "027", "099"],
          amount: 60000,
          method: "mercadopago",
          status: "approved",
        },
        {
          id: "ORD-HUA-002",
          name: "Lucía Fernández (Plantel Hockey)",
          email: "lucia.hockey@huazihul.com",
          dni: "36912340",
          phone: "2645234567",
          numbers: ["010", "015", "022"],
          amount: 45000,
          method: "mercadopago",
          status: "approved",
        },
        {
          id: "ORD-HUA-003",
          name: "Facundo Quiroga (Primera Rugby)",
          email: "facu.quiroga@sanjuan.com",
          dni: "39112233",
          phone: "2645889900",
          numbers: ["001", "005", "019", "033", "045"],
          amount: 75000,
          method: "efectivo",
          status: "approved",
        },
        {
          id: "ORD-HUA-004",
          name: "Familia Rodríguez (Rugby Infantil M10)",
          email: "rodriguez.familia@gmail.com",
          dni: "31220445",
          phone: "2644990011",
          numbers: ["050", "077", "127"],
          amount: 45000,
          method: "mercadopago",
          status: "approved",
        },
      ]

      for (const ord of demoOrders) {
        statements.push({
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
          statements.push({
            sql: "UPDATE tickets SET status = 'paid', order_id = ?, updated_at = ? WHERE number = ?",
            args: [ord.id, now, num],
          })
        }
      }

      await db.batch(statements, "write")
    }

    isInitialized = true
  } catch (error) {
    console.error("Error al inicializar la base de datos:", error)
  }
}
