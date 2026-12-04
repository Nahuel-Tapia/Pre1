import { db, initDB } from "@/lib/db"
import { sendOrderConfirmationEmail, sendPaymentRejectedEmail } from "@/lib/services/email"
import { generateSecureOrderId } from "@/lib/services/security"

export interface TicketDBItem {
  number: string
  status: "available" | "reserved" | "paid"
  orderId?: string | null
  sessionId?: string | null
  reservedUntil?: number | null
}

const RESERVATION_MINUTES = 10

/** Limpia reservas expiradas que no fueron pagadas dentro del tiempo límite */
const CLEANUP_THROTTLE_MS = 20_000
let lastCleanupAt = 0

export async function cleanupExpiredReservations(force = false) {
  await initDB()
  const now = Date.now()
  if (!force && now - lastCleanupAt < CLEANUP_THROTTLE_MS) {
    return
  }
  lastCleanupAt = now
  const expirationThreshold = now - RESERVATION_MINUTES * 60 * 1000

  // 1. Marcar como 'expired' las órdenes en estado 'pending' creadas hace más de 10 minutos
  await db.execute({
    sql: `UPDATE orders 
          SET status = 'expired' 
          WHERE status = 'pending' AND created_at < ?`,
    args: [expirationThreshold],
  })

  // 2. Liberar los números en la tabla tickets cuyo tiempo de reserva se venció,
  // pero NUNCA liberar un boleto si su orden asociada ya figura como 'approved' o 'pending_review' (transferencia con comprobante).
  await db.execute({
    sql: `UPDATE tickets 
          SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL 
          WHERE status = 'reserved' 
            AND (reserved_until < ? OR reserved_until IS NULL)
            AND (order_id IS NULL OR order_id NOT IN (SELECT id FROM orders WHERE status IN ('approved', 'pending_review')))`,
    args: [now],
  })
}

/** Obtiene el mapa completo de estados de boletos para sincronización en tiempo real */
export async function getLiveTicketStatuses(sessionId?: string) {
  await initDB()
  await cleanupExpiredReservations()

  const res = await db.execute(
    "SELECT number, status, session_id as sessionId, reserved_until as reservedUntil FROM tickets WHERE status != 'available'"
  )

  const map: Record<string, { status: "mine" | "occupied" | "paid"; reservedUntil?: number }> = {}

  res.rows.forEach((r) => {
    const num = String(r.number)
    const st = String(r.status)
    const sId = r.sessionId ? String(r.sessionId) : null
    const until = r.reservedUntil ? Number(r.reservedUntil) : undefined

    if (st === "paid") {
      map[num] = { status: "paid" }
    } else if (st === "reserved") {
      if (sessionId && sId === sessionId) {
        map[num] = { status: "mine", reservedUntil: until }
      } else {
        map[num] = { status: "occupied", reservedUntil: until }
      }
    }
  })

  return map
}

/** Obtiene lista de boletos para la grilla pública */
export async function getDBTickets(search = "", filter: "all" | "available" = "all", limit = 100): Promise<TicketDBItem[]> {
  await initDB()
  await cleanupExpiredReservations()

  let sql = "SELECT number, status, order_id as orderId, session_id as sessionId, reserved_until as reservedUntil FROM tickets"
  const conditions: string[] = []
  const args: (string | number)[] = []

  if (search) {
    conditions.push("number LIKE ?")
    args.push(`%${search}%`)
  }

  if (filter === "available") {
    conditions.push("status = 'available'")
  }

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ")
  }

  sql += " ORDER BY CAST(number AS INTEGER) ASC LIMIT ?"
  args.push(limit)

  const res = await db.execute({ sql, args })
  return res.rows.map((row) => ({
    number: String(row.number),
    status: row.status as "available" | "reserved" | "paid",
    orderId: row.orderId ? String(row.orderId) : null,
    sessionId: row.sessionId ? String(row.sessionId) : null,
    reservedUntil: row.reservedUntil ? Number(row.reservedUntil) : null,
  }))
}

/**
 * Bloquea o desbloquea una butaca/número en tiempo real para una sesión específica.
 */
export async function toggleSeatLock(
  number: string,
  sessionId: string
): Promise<{
  success: boolean
  action?: "locked" | "unlocked"
  reservedUntil?: number
  code?: "OCCUPIED" | "MAX_LIMIT" | "NOT_FOUND"
  error?: string
}> {
  await initDB()
  await cleanupExpiredReservations(true)

  const now = Date.now()
  const reservedUntil = now + RESERVATION_MINUTES * 60 * 1000

  // 1. Consultar estado del boleto
  const check = await db.execute({
    sql: "SELECT status, session_id, order_id, reserved_until FROM tickets WHERE number = ?",
    args: [number],
  })

  if (check.rows.length === 0) {
    return { success: false, code: "NOT_FOUND", error: "El número especificado no existe." }
  }

  const row = check.rows[0]
  const currentStatus = String(row.status)
  const currentSession = row.session_id ? String(row.session_id) : null
  const currentOrderId = row.order_id ? String(row.order_id) : null

  // 2. Si ya está comprado, no se puede modificar
  if (currentStatus === "paid") {
    return { success: false, code: "OCCUPIED", error: "Este boleto ya fue comprado." }
  }

  // 3. Si la sesión actual ya lo tiene reservado (sin orden creada) -> Desbloquear (toggle off)
  if (currentStatus === "reserved" && currentSession === sessionId && !currentOrderId) {
    await db.execute({
      sql: "UPDATE tickets SET status = 'available', session_id = NULL, order_id = NULL, reserved_until = NULL, updated_at = ? WHERE number = ? AND session_id = ? AND order_id IS NULL",
      args: [now, number, sessionId],
    })
    return { success: true, action: "unlocked" }
  }

  // 4. Si está reservado por otra sesión activa u orden -> Error de colisión en tiempo real
  if (currentStatus === "reserved") {
    return { success: false, code: "OCCUPIED", error: "Este boleto acaba de ser reservado por otro comprador." }
  }

  // 5. Si está disponible -> Verificar límite máximo de 5 boletos por reserva/sesión
  const countRes = await db.execute({
    sql: "SELECT COUNT(*) as count FROM tickets WHERE session_id = ? AND status = 'reserved' AND order_id IS NULL",
    args: [sessionId],
  })
  const currentCount = Number(countRes.rows[0]?.count || 0)
  if (currentCount >= 5) {
    return { success: false, code: "MAX_LIMIT", error: "Solo podés reservar un máximo de 5 números por compra." }
  }

  const lockRes = await db.execute({
    sql: "UPDATE tickets SET status = 'reserved', session_id = ?, reserved_until = ?, updated_at = ? WHERE number = ? AND status = 'available'",
    args: [sessionId, reservedUntil, now, number],
  })

  if (lockRes.rowsAffected === 0) {
    return { success: false, code: "OCCUPIED", error: "No se pudo reservar el número. Intentá con otro." }
  }

  return { success: true, action: "locked", reservedUntil }
}

/** Creación atómica de orden y reserva de boletos en una única transacción en DB */
export async function createOrderWithTicketsAtomic(params: {
  orderId: string
  buyerName: string
  buyerEmail: string
  buyerDni: string
  buyerPhone: string
  ticketCount: number
  totalAmount: number
  requestTarget: string[] | number
  sessionId?: string
}): Promise<{ success: boolean; numbers: string[]; reservedUntil?: number; error?: string }> {
  await initDB()
  await cleanupExpiredReservations(true)

  const now = Date.now()
  const reservedUntil = now + RESERVATION_MINUTES * 60 * 1000
  let targetNumbers: string[] = []

  if (Array.isArray(params.requestTarget)) {
    const uniqueNums = Array.from(new Set(params.requestTarget.map((n) => String(n).trim()).filter(Boolean)))
    if (uniqueNums.length !== params.ticketCount) {
      return { success: false, numbers: [], error: "La cantidad de números seleccionados no coincide con el pedido." }
    }
    targetNumbers = uniqueNums
  } else {
    const res = await db.execute({
      sql: "SELECT number FROM tickets WHERE status = 'available' ORDER BY RANDOM() LIMIT ?",
      args: [params.requestTarget],
    })

    if (res.rows.length < params.requestTarget) {
      return { success: false, numbers: [], error: "No hay suficientes números disponibles." }
    }

    targetNumbers = res.rows.map((r) => String(r.number))
  }

  // Verificar disponibilidad estricta (jamás pisar tickets con order_id activo o pending_review)
  const placeholders = targetNumbers.map(() => "?").join(",")
  const sqlCheck = params.sessionId
    ? `SELECT number FROM tickets WHERE number IN (${placeholders}) AND (status = 'available' OR (status = 'reserved' AND session_id = ? AND order_id IS NULL))`
    : `SELECT number FROM tickets WHERE number IN (${placeholders}) AND status = 'available'`
  const argsCheck = params.sessionId ? [...targetNumbers, params.sessionId] : [...targetNumbers]

  const checkRes = await db.execute({
    sql: sqlCheck,
    args: argsCheck,
  })

  if (checkRes.rows.length !== targetNumbers.length) {
    return {
      success: false,
      numbers: [],
      error: "Uno o más de los números seleccionados ya fueron reservados por otro comprador.",
    }
  }

  // Transacción atómica con guardia WHERE en cada UPDATE para evitar colisión concurrente
  const selectedNumbersStr = targetNumbers.join(",")
  const statements = [
    {
      sql: `INSERT INTO orders (id, buyer_name, buyer_email, buyer_dni, buyer_phone, ticket_count, total_amount, status, payment_method, selected_numbers, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'mercadopago', ?, ?)`,
      args: [
        params.orderId,
        params.buyerName,
        params.buyerEmail,
        params.buyerDni,
        params.buyerPhone,
        params.ticketCount,
        params.totalAmount,
        selectedNumbersStr,
        now,
      ],
    },
    ...targetNumbers.map((num) =>
      params.sessionId
        ? {
            sql: "UPDATE tickets SET status = 'reserved', order_id = ?, session_id = NULL, reserved_until = ?, updated_at = ? WHERE number = ? AND (status = 'available' OR (status = 'reserved' AND session_id = ? AND order_id IS NULL))",
            args: [params.orderId, reservedUntil, now, num, params.sessionId],
          }
        : {
            sql: "UPDATE tickets SET status = 'reserved', order_id = ?, session_id = NULL, reserved_until = ?, updated_at = ? WHERE number = ? AND status = 'available'",
            args: [params.orderId, reservedUntil, now, num],
          }
    ),
  ]

  const batchResults = await db.batch(statements, "write")
  const ticketUpdateResults = batchResults.slice(1)
  const allClaimed = ticketUpdateResults.every((r) => (r.rowsAffected ?? 0) === 1)

  if (!allClaimed) {
    await db.batch(
      [
        {
          sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE order_id = ? AND status != 'paid'",
          args: [Date.now(), params.orderId],
        },
        {
          sql: "DELETE FROM orders WHERE id = ? AND status = 'pending'",
          args: [params.orderId],
        },
      ],
      "write"
    )
    return {
      success: false,
      numbers: [],
      error: "Uno o más de los números elegidos acaban de ser tomados por otro comprador. Elegí otros números.",
    }
  }

  return { success: true, numbers: targetNumbers, reservedUntil }
}

/** Reserva en lote atómica para el checkout final */
export async function reserveTicketsAtomic(
  request: string[] | number,
  orderId: string,
  sessionId?: string
): Promise<{ success: boolean; numbers: string[]; reservedUntil?: number; error?: string }> {
  await initDB()
  await cleanupExpiredReservations()

  const now = Date.now()
  const reservedUntil = now + RESERVATION_MINUTES * 60 * 1000
  let targetNumbers: string[] = []

  if (Array.isArray(request)) {
    targetNumbers = request
  } else {
    const res = await db.execute({
      sql: "SELECT number FROM tickets WHERE status = 'available' ORDER BY RANDOM() LIMIT ?",
      args: [request],
    })

    if (res.rows.length < request) {
      return { success: false, numbers: [], error: "No hay suficientes números disponibles." }
    }

    targetNumbers = res.rows.map((r) => String(r.number))
  }

  // Si son números reservados previamente por la misma sesión, disponibles o expirados
  const placeholders = targetNumbers.map(() => "?").join(",")
  const sqlCheck = sessionId
    ? `SELECT number FROM tickets WHERE number IN (${placeholders}) AND (status = 'available' OR session_id = ? OR reserved_until < ?)`
    : `SELECT number FROM tickets WHERE number IN (${placeholders}) AND (status = 'available' OR reserved_until < ?)`
  const argsCheck = sessionId ? [...targetNumbers, sessionId, now] : [...targetNumbers, now]

  const checkRes = await db.execute({
    sql: sqlCheck,
    args: argsCheck,
  })

  if (checkRes.rows.length !== targetNumbers.length) {
    return {
      success: false,
      numbers: [],
      error: "Uno o más de los números seleccionados ya fueron reservados por otro comprador.",
    }
  }

  const statements = targetNumbers.map((num) => ({
    sql: "UPDATE tickets SET status = 'reserved', order_id = ?, reserved_until = ?, updated_at = ? WHERE number = ?",
    args: [orderId, reservedUntil, now, num],
  }))

  await db.batch(statements, "write")

  return { success: true, numbers: targetNumbers, reservedUntil }
}

/** Aprobar el pago de una orden y marcar sus tickets como 'paid' definitivamente */
export async function approveOrderAndTickets(
  orderId: string,
  mpPaymentId?: string,
  options?: { ignoreExpiration?: boolean }
): Promise<{ success: boolean; expired?: boolean; reason?: string }> {
  await initDB()
  const now = Date.now()
  const MAX_RESERVATION_MS = 10 * 60 * 1000 // 10 minutos

  const orderCheck = await db.execute({
    sql: "SELECT buyer_name, buyer_email, total_amount, ticket_count, status, selected_numbers, created_at FROM orders WHERE id = ?",
    args: [orderId],
  })
  
  if (orderCheck.rows.length === 0) return { success: false, reason: "Orden no encontrada." }
  const orderData = orderCheck.rows[0]
  const currentStatus = String(orderData.status)
  const expectedCount = Math.max(0, Number(orderData.ticket_count) || 0)

  // Si la orden fue devuelta explícitamente por el administrador, no la re-aprobamos automáticamente por un webhook tardío
  if (currentStatus === "refunded" && mpPaymentId !== "ADMIN_MANUAL_APPROVAL") {
    return { success: true }
  }

  // Verificar si ya está aprobada Y además ya tiene todos sus boletos marcados como 'paid'
  if (currentStatus === "approved") {
    const existingPaid = await db.execute({
      sql: "SELECT number FROM tickets WHERE order_id = ? AND status = 'paid'",
      args: [orderId],
    })
    if (existingPaid.rows.length >= expectedCount) {
      return { success: true }
    }
    console.warn(`⚠️ Orden #${orderId} figuraba 'approved' pero tenía ${existingPaid.rows.length}/${expectedCount} boletos pagados. Reparando asignación...`)
  }
  
  const createdAt = Number(orderData.created_at) || 0
  const elapsedMs = now - createdAt
  
  // Si la pasarela de pagos nos dice explícitamente que pagó, NUNCA expiramos la orden por tiempo.
  if (!options?.ignoreExpiration && elapsedMs > MAX_RESERVATION_MS) {
    console.warn(`⏳ Orden #${orderId} excedió el tiempo límite de compra (${Math.round(elapsedMs / 60000)} min). Rechazando...`)
    await rejectOrderAndReleaseTickets(orderId, mpPaymentId || "EXPIRED_TIME_LIMIT")
    return { success: false, expired: true, reason: "Tiempo límite de compra (10 minutos) excedido." }
  }

  // 1. Marcar inmediatamente como 'paid' cualquier boleto que aún tenga order_id = orderId
  // Esto evita que un cleanupExpiredReservations() concurrente los libere mientras procesamos.
  await db.execute({
    sql: "UPDATE tickets SET status = 'paid', reserved_until = NULL, updated_at = ? WHERE order_id = ?",
    args: [now, orderId],
  })

  // 2. Consultar cuántos boletos quedaron efectivamente marcados como 'paid' para esta orden
  let paidTicketsRes = await db.execute({
    sql: "SELECT number FROM tickets WHERE order_id = ? AND status = 'paid' ORDER BY CAST(number AS INTEGER) ASC",
    args: [orderId],
  })

  // 3. Si faltan boletos por asignar (porque habían expirado o se liberaron por condición de carrera)
  let missingCount = expectedCount - paidTicketsRes.rows.length

  if (missingCount > 0 && orderData.selected_numbers) {
    // 3a. Priorizar recuperar los números exactos que el comprador había elegido originalmente si siguen disponibles
    const originalPreferred = String(orderData.selected_numbers)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    for (const num of originalPreferred) {
      if (missingCount <= 0) break
      const claimOrig = await db.execute({
        sql: "UPDATE tickets SET status = 'paid', order_id = ?, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE number = ? AND (status = 'available' OR (status = 'reserved' AND order_id = ?))",
        args: [orderId, now, num, orderId],
      })
      if (claimOrig.rowsAffected > 0) {
        missingCount--
      }
    }
  }

  // 3b. Si aún faltan boletos (porque el original fue comprado por otra persona o no estaba guardado), asignar disponibles
  if (missingCount > 0) {
    console.warn(`⚠️ Orden #${orderId} requiere asignar ${missingCount} boleto(s) disponible(s)...`)
    for (let attempt = 0; attempt < 3 && missingCount > 0; attempt++) {
      const candidates = await db.execute({
        sql: "SELECT number FROM tickets WHERE status = 'available' ORDER BY RANDOM() LIMIT ?",
        args: [missingCount],
      })
      if (candidates.rows.length === 0) break

      for (const row of candidates.rows) {
        if (missingCount <= 0) break
        const num = String(row.number)
        const claimRes = await db.execute({
          sql: "UPDATE tickets SET status = 'paid', order_id = ?, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE number = ? AND status = 'available'",
          args: [orderId, now, num],
        })
        if (claimRes.rowsAffected > 0) {
          missingCount--
        }
      }
    }
  }

  // 4. Actualizar estado final de la orden a 'approved' y guardar números definitivos de forma atómica
  paidTicketsRes = await db.execute({
    sql: "SELECT number FROM tickets WHERE order_id = ? AND status = 'paid' ORDER BY CAST(number AS INTEGER) ASC",
    args: [orderId],
  })
  const tickets = paidTicketsRes.rows.map((r) => String(r.number))
  const finalNumbersCsv = tickets.join(",") || null

  let transitionedToApproved = false
  if (currentStatus !== "approved") {
    const updateRes = await db.execute({
      sql: `UPDATE orders
            SET status = 'approved',
                mp_payment_id = COALESCE(?, mp_payment_id, 'MP-DIRECT'),
                selected_numbers = COALESCE(?, selected_numbers)
            WHERE id = ? AND status NOT IN ('approved', 'refunded')`,
      args: [mpPaymentId || null, finalNumbersCsv, orderId],
    })
    transitionedToApproved = (updateRes.rowsAffected ?? 0) === 1
  } else if (finalNumbersCsv) {
    await db.execute({
      sql: "UPDATE orders SET selected_numbers = ? WHERE id = ?",
      args: [finalNumbersCsv, orderId],
    })
  }

  if (tickets.length < expectedCount) {
    console.error(`🚨 ALERTA: Orden #${orderId} pagada pero solo se pudieron asignar ${tickets.length} de ${expectedCount} boletos.`)
  }

  // Enviar email de confirmación únicamente al caller que ganó la transición atómica a 'approved'
  // (evita correos duplicados si Webhook MP y /confirmacion llegan en el mismo milisegundo)
  if (transitionedToApproved) {
    await sendOrderConfirmationEmail({
      orderId,
      buyerName: String(orderData.buyer_name),
      buyerEmail: String(orderData.buyer_email),
      tickets,
      ticketCount: tickets.length || expectedCount,
      totalAmount: Number(orderData.total_amount),
    })
  }

  return { success: true }
}

/** Rechazar orden y liberar números */
export async function rejectOrderAndReleaseTickets(
  orderId: string,
  mpPaymentId?: string,
  options?: { silent?: boolean }
): Promise<boolean> {
  await initDB()
  const now = Date.now()

  const orderCheck = await db.execute({
    sql: "SELECT buyer_name, buyer_email, ticket_count, total_amount, status FROM orders WHERE id = ?",
    args: [orderId],
  })

  if (orderCheck.rows.length === 0) return false
  const orderData = orderCheck.rows[0]
  const currentStatus = String(orderData.status)

  // PROTECCIÓN CRÍTICA: Jamás rechazar ni liberar los boletos de una orden que ya fue APROBADA o DEVUELTA.
  // Evita que un webhook retrasado de un intento fallido anterior libere los boletos de una compra ya pagada.
  if (currentStatus === "approved" || currentStatus === "refunded") {
    console.warn(`🛡️ [RejectOrder] Ignorando intento de rechazo sobre orden #${orderId} porque ya tiene estado '${currentStatus}'.`)
    return false
  }

  const batchResults = await db.batch(
    [
      {
        sql: "UPDATE orders SET status = 'rejected', mp_payment_id = ? WHERE id = ? AND status NOT IN ('approved', 'refunded', 'rejected')",
        args: [mpPaymentId || "MP-REJECTED", orderId],
      },
      {
        sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE order_id = ? AND status != 'paid'",
        args: [now, orderId],
      },
    ],
    "write"
  )

  const transitionedToRejected = (batchResults[0]?.rowsAffected ?? 0) === 1

  if (transitionedToRejected && (currentStatus === "pending" || currentStatus === "pending_review") && !options?.silent) {
    await sendPaymentRejectedEmail({
      buyerName: String(orderData.buyer_name),
      buyerEmail: String(orderData.buyer_email),
      orderId,
      tickets: [],
      ticketCount: Number(orderData.ticket_count || 0),
      totalAmount: Number(orderData.total_amount || 0),
    })
  }

  return true
}


/**
 * Registro de venta en efectivo presencial en el local de Club Huazihul (Terminal POS).
 * Ejecuta la creación de la orden 'approved' y la adjudicación atómica de los boletos a 'paid'.
 */
export async function createCashOrderAtomic(params: {
  buyerName: string
  buyerDni: string
  buyerPhone: string
  buyerEmail?: string
  ticketCount: number
  totalAmount: number
  selectedNumbers?: string[]
}): Promise<{
  success: boolean
  orderId?: string
  numbers?: string[]
  error?: string
}> {
  await initDB()
  await cleanupExpiredReservations(true)

  const now = Date.now()
  let targetNumbers: string[] = []

  // 1. Asignación manual o aleatoria
  if (params.selectedNumbers && params.selectedNumbers.length > 0) {
    targetNumbers = Array.from(new Set(params.selectedNumbers.map((n) => String(n).trim()).filter(Boolean)))

    const placeholders = targetNumbers.map(() => "?").join(",")
    const checkRes = await db.execute({
      sql: `SELECT number FROM tickets WHERE number IN (${placeholders}) AND status = 'available'`,
      args: targetNumbers,
    })

    if (checkRes.rows.length !== targetNumbers.length) {
      const found = new Set(checkRes.rows.map((r) => String(r.number)))
      const unavailable = targetNumbers.filter((n) => !found.has(n))
      return {
        success: false,
        error: `Los siguientes números ya no están disponibles: ${unavailable.join(", ")}`,
      }
    }
  } else {
    const count = Number(params.ticketCount)
    if (isNaN(count) || count <= 0) {
      return { success: false, error: "La cantidad de boletos debe ser mayor a 0." }
    }

    const res = await db.execute({
      sql: "SELECT number FROM tickets WHERE status = 'available' ORDER BY RANDOM() LIMIT ?",
      args: [count],
    })

    if (res.rows.length < count) {
      return {
        success: false,
        error: `No hay suficiente stock disponible. Disponibles: ${res.rows.length}, Solicitados: ${count}`,
      }
    }

    targetNumbers = res.rows.map((r) => String(r.number))
  }

  // 2. Generar ID único criptográfico de orden en efectivo
  const orderId = generateSecureOrderId("ORD-EF")
  const finalEmail = params.buyerEmail?.trim() || "sin-correo@clubhuazihul.com"
  const selectedNumbersStr = targetNumbers.join(",")

  // 3. Batch write atómico en SQLite/Turso
  const statements = [
    {
      sql: `INSERT INTO orders (id, buyer_name, buyer_email, buyer_dni, buyer_phone, ticket_count, total_amount, status, payment_method, mp_payment_id, selected_numbers, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 'efectivo', 'EFECTIVO-LOCAL', ?, ?)`,
      args: [
        orderId,
        params.buyerName.trim(),
        finalEmail,
        params.buyerDni.trim(),
        params.buyerPhone.trim(),
        targetNumbers.length,
        params.totalAmount,
        selectedNumbersStr,
        now,
      ],
    },
    ...targetNumbers.map((num) => ({
      sql: "UPDATE tickets SET status = 'paid', order_id = ?, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE number = ? AND status = 'available'",
      args: [orderId, now, num],
    })),
  ]

  const batchResults = await db.batch(statements, "write")
  const ticketUpdateResults = batchResults.slice(1)
  const allClaimed = ticketUpdateResults.every((r) => (r.rowsAffected ?? 0) === 1)

  if (!allClaimed) {
    await db.batch(
      [
        {
          sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE order_id = ?",
          args: [Date.now(), orderId],
        },
        {
          sql: "DELETE FROM orders WHERE id = ?",
          args: [orderId],
        },
      ],
      "write"
    )
    return {
      success: false,
      error: "Uno o más de los números elegidos acaban de ser tomados por otro comprador. Refrescá la lista e intentá nuevamente.",
    }
  }

  // 4. Si el cliente tiene email real, enviar comprobante por correo
  if (params.buyerEmail && params.buyerEmail.includes("@") && !params.buyerEmail.includes("sin-correo")) {
    try {
      await sendOrderConfirmationEmail({
        orderId,
        buyerName: params.buyerName.trim(),
        buyerEmail: params.buyerEmail.trim(),
        tickets: targetNumbers,
        totalAmount: params.totalAmount,
      })
    } catch (emailErr) {
      console.error("Error al enviar comprobante por correo en venta en efectivo:", emailErr)
    }
  }

  return {
    success: true,
    orderId,
    numbers: targetNumbers,
  }
}


/**
 * Libera los boletos de una orden (total o parcialmente) por devolución de dinero
 * y los vuelve a poner en vigencia ('available') para su venta pública.
 */
export async function refundOrderAndReleaseTickets(
  orderId: string,
  ticketNumbers?: string[]
): Promise<{
  success: boolean
  releasedNumbers?: string[]
  orderStatus?: "refunded" | "approved"
  error?: string
}> {
  await initDB()
  const now = Date.now()

  const orderRes = await db.execute({
    sql: "SELECT id, status, ticket_count, total_amount FROM orders WHERE id = ?",
    args: [orderId],
  })

  if (orderRes.rows.length === 0) {
    return { success: false, error: "Orden no encontrada." }
  }

  const order = orderRes.rows[0]
  const currentStatus = String(order.status)

  if (currentStatus === "refunded") {
    return { success: false, error: "Esta orden ya fue marcada como devuelta anteriormente." }
  }

  if (currentStatus !== "approved") {
    return {
      success: false,
      error: "Solo se puede registrar una devolución sobre órdenes APROBADAS. Para órdenes pendientes utilizá 'Rechazar y Liberar'.",
    }
  }

  const ticketsRes = await db.execute({
    sql: "SELECT number FROM tickets WHERE order_id = ? ORDER BY CAST(number AS INTEGER) ASC",
    args: [orderId],
  })

  const allOrderNumbers = ticketsRes.rows.map((r) => String(r.number))

  if (allOrderNumbers.length === 0) {
    // Si por algún motivo la orden aprobada no tiene boletos vinculados, solo marcamos la orden como devuelta
    await db.execute({
      sql: "UPDATE orders SET status = 'refunded' WHERE id = ?",
      args: [orderId],
    })
    return { success: true, releasedNumbers: [], orderStatus: "refunded" }
  }

  let toRelease: string[] = allOrderNumbers
  if (Array.isArray(ticketNumbers) && ticketNumbers.length > 0) {
    const requestedSet = new Set(ticketNumbers.map(String))
    toRelease = allOrderNumbers.filter((n) => requestedSet.has(n))
    if (toRelease.length === 0) {
      return { success: false, error: "Ninguno de los números seleccionados pertenece a esta orden." }
    }
  }

  const isFullRefund = toRelease.length === allOrderNumbers.length
  const statements: { sql: string; args: (string | number | null)[] }[] = toRelease.map((num) => ({
    sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE number = ? AND order_id = ?",
    args: [now, num, orderId],
  }))

  if (isFullRefund) {
    statements.push({
      sql: "UPDATE orders SET status = 'refunded' WHERE id = ?",
      args: [orderId],
    })
  } else {
    const releasedSet = new Set(toRelease)
    const remainingNumbers = allOrderNumbers.filter((n) => !releasedSet.has(n))
    const remainingCount = remainingNumbers.length
    const prevCount = Number(order.ticket_count) || allOrderNumbers.length
    const prevTotal = Number(order.total_amount) || 0
    const newTotal = prevCount > 0 ? Math.max(0, Math.round((prevTotal / prevCount) * remainingCount)) : 0

    statements.push({
      sql: "UPDATE orders SET ticket_count = ?, total_amount = ?, selected_numbers = ? WHERE id = ?",
      args: [remainingCount, newTotal, remainingNumbers.join(","), orderId],
    })
  }

  await db.batch(statements, "write")

  return {
    success: true,
    releasedNumbers: toRelease,
    orderStatus: isFullRefund ? "refunded" : "approved",
  }
}

/**
 * Creación atómica de una orden por Transferencia Bancaria con comprobante adjunto.
 * Queda en estado 'pending_review' (en verificación por el administrador) y sus números
 * permanecen protegidos contra la limpieza automática de 10 minutos hasta que el admin apruebe o rechace.
 */
export async function createTransferOrderWithReceiptAtomic(params: {
  orderId: string
  buyerName: string
  buyerEmail: string
  buyerDni: string
  buyerPhone: string
  ticketCount: number
  totalAmount: number
  requestTarget: string[] | number
  sessionId?: string
  receipt: {
    mimeType: string
    fileName: string
    fileData: string
    transferReference?: string
  }
}): Promise<{ success: boolean; numbers: string[]; error?: string }> {
  await initDB()
  await cleanupExpiredReservations(true)

  const now = Date.now()
  const reviewReservedUntil = now + 72 * 60 * 60 * 1000 // 72h (además protegido mientras status = 'pending_review')
  let targetNumbers: string[] = []

  if (Array.isArray(params.requestTarget)) {
    const uniqueNums = Array.from(new Set(params.requestTarget.map((n) => String(n).trim()).filter(Boolean)))
    if (uniqueNums.length !== params.ticketCount) {
      return { success: false, numbers: [], error: "La cantidad de números seleccionados no coincide con el pedido." }
    }
    targetNumbers = uniqueNums
  } else {
    const res = await db.execute({
      sql: "SELECT number FROM tickets WHERE status = 'available' ORDER BY RANDOM() LIMIT ?",
      args: [params.requestTarget],
    })

    if (res.rows.length < params.requestTarget) {
      return { success: false, numbers: [], error: "No hay suficientes números disponibles." }
    }

    targetNumbers = res.rows.map((r) => String(r.number))
  }

  // Verificar disponibilidad estricta (jamás pisar números de otra orden o transferencia en revisión)
  const placeholders = targetNumbers.map(() => "?").join(",")
  const sqlCheck = params.sessionId
    ? `SELECT number FROM tickets WHERE number IN (${placeholders}) AND (status = 'available' OR (status = 'reserved' AND session_id = ? AND order_id IS NULL))`
    : `SELECT number FROM tickets WHERE number IN (${placeholders}) AND status = 'available'`
  const argsCheck = params.sessionId ? [...targetNumbers, params.sessionId] : [...targetNumbers]

  const checkRes = await db.execute({
    sql: sqlCheck,
    args: argsCheck,
  })

  if (checkRes.rows.length !== targetNumbers.length) {
    return {
      success: false,
      numbers: [],
      error: "Uno o más de los números seleccionados ya fueron reservados por otro comprador.",
    }
  }

  const selectedNumbersStr = targetNumbers.join(",")
  const transferRef = params.receipt.transferReference?.trim() || null

  const statements = [
    {
      sql: `INSERT INTO orders (id, buyer_name, buyer_email, buyer_dni, buyer_phone, ticket_count, total_amount, status, payment_method, mp_payment_id, selected_numbers, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_review', 'transferencia', ?, ?, ?)`,
      args: [
        params.orderId,
        params.buyerName,
        params.buyerEmail,
        params.buyerDni,
        params.buyerPhone,
        params.ticketCount,
        params.totalAmount,
        transferRef || "TRANSFERENCIA-COMPROBANTE",
        selectedNumbersStr,
        now,
      ],
    },
    {
      sql: `INSERT INTO payment_receipts (order_id, mime_type, file_name, file_data, transfer_reference, uploaded_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        params.orderId,
        params.receipt.mimeType,
        params.receipt.fileName,
        params.receipt.fileData,
        transferRef,
        now,
      ],
    },
    ...targetNumbers.map((num) =>
      params.sessionId
        ? {
            sql: "UPDATE tickets SET status = 'reserved', order_id = ?, session_id = NULL, reserved_until = ?, updated_at = ? WHERE number = ? AND (status = 'available' OR (status = 'reserved' AND session_id = ? AND order_id IS NULL))",
            args: [params.orderId, reviewReservedUntil, now, num, params.sessionId],
          }
        : {
            sql: "UPDATE tickets SET status = 'reserved', order_id = ?, session_id = NULL, reserved_until = ?, updated_at = ? WHERE number = ? AND status = 'available'",
            args: [params.orderId, reviewReservedUntil, now, num],
          }
    ),
  ]

  const batchResults = await db.batch(statements, "write")
  const ticketUpdateResults = batchResults.slice(2)
  const allClaimed = ticketUpdateResults.every((r) => (r.rowsAffected ?? 0) === 1)

  if (!allClaimed) {
    await db.batch(
      [
        {
          sql: "UPDATE tickets SET status = 'available', order_id = NULL, session_id = NULL, reserved_until = NULL, updated_at = ? WHERE order_id = ? AND status != 'paid'",
          args: [Date.now(), params.orderId],
        },
        {
          sql: "DELETE FROM payment_receipts WHERE order_id = ?",
          args: [params.orderId],
        },
        {
          sql: "DELETE FROM orders WHERE id = ? AND status = 'pending_review'",
          args: [params.orderId],
        },
      ],
      "write"
    )
    return {
      success: false,
      numbers: [],
      error: "Uno o más de los números elegidos acaban de ser tomados por otro comprador. Elegí otros números.",
    }
  }

  return { success: true, numbers: targetNumbers }
}
