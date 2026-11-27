const express = require("express");
const db = require("./db");
const { requireAuth, requireAdmin } = require("./auth");

const router = express.Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(str) {
  if (!DATE_RE.test(str || "")) return null;
  const d = new Date(str + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

function nightsBetween(checkIn, checkOut) {
  return Math.round((checkOut - checkIn) / 86400000);
}

// Yesterday (UTC) is the earliest allowed check-in, so guests in any timezone can book "today"
function todayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
}

// A room is unavailable if a confirmed booking overlaps [checkIn, checkOut)
function isRoomAvailable(roomId, checkIn, checkOut) {
  const clash = db
    .prepare(
      `SELECT id FROM bookings
       WHERE room_id = ? AND status = 'confirmed'
         AND check_in < ? AND check_out > ?`
    )
    .get(roomId, checkOut, checkIn);
  return !clash;
}

function formatRoom(r) {
  return { ...r, amenities: r.amenities ? r.amenities.split(",").map((a) => a.trim()) : [] };
}

/* ---------- Rooms (public) ---------- */

router.get("/rooms", (req, res) => {
  const { type, guests, minPrice, maxPrice, checkIn, checkOut } = req.query;

  let sql = "SELECT * FROM rooms WHERE active = 1";
  const params = [];

  if (type && type !== "all") {
    sql += " AND type = ?";
    params.push(type);
  }
  if (guests && Number(guests) > 0) {
    sql += " AND capacity >= ?";
    params.push(Number(guests));
  }
  if (minPrice && !Number.isNaN(Number(minPrice))) {
    sql += " AND price_per_night >= ?";
    params.push(Number(minPrice));
  }
  if (maxPrice && !Number.isNaN(Number(maxPrice))) {
    sql += " AND price_per_night <= ?";
    params.push(Number(maxPrice));
  }
  sql += " ORDER BY price_per_night ASC";

  let rooms = db.prepare(sql).all(...params);

  const ci = parseDate(checkIn);
  const co = parseDate(checkOut);
  if (ci && co && co > ci) {
    rooms = rooms.filter((r) => isRoomAvailable(r.id, checkIn, checkOut));
  }

  res.json({ rooms: rooms.map(formatRoom) });
});

router.get("/rooms/:id", (req, res) => {
  const room = db.prepare("SELECT * FROM rooms WHERE id = ? AND active = 1").get(req.params.id);
  if (!room) return res.status(404).json({ error: "Room not found." });
  res.json({ room: formatRoom(room) });
});

/* ---------- Bookings (logged-in guests) ---------- */

router.post("/bookings", requireAuth, (req, res) => {
  const roomId = Number(req.body.roomId);
  const guests = Number(req.body.guests);
  const checkInStr = req.body.checkIn;
  const checkOutStr = req.body.checkOut;

  const room = db.prepare("SELECT * FROM rooms WHERE id = ? AND active = 1").get(roomId);
  if (!room) return res.status(404).json({ error: "Room not found." });

  const ci = parseDate(checkInStr);
  const co = parseDate(checkOutStr);
  if (!ci || !co) return res.status(400).json({ error: "Please provide valid dates." });
  if (ci < todayUtc()) return res.status(400).json({ error: "Check-in cannot be in the past." });
  if (co <= ci) return res.status(400).json({ error: "Check-out must be after check-in." });

  if (!Number.isInteger(guests) || guests < 1) {
    return res.status(400).json({ error: "Number of guests must be at least 1." });
  }
  if (guests > room.capacity) {
    return res
      .status(400)
      .json({ error: `This room sleeps at most ${room.capacity} guest${room.capacity === 1 ? "" : "s"}.` });
  }

  const nights = nightsBetween(ci, co);
  const total = nights * room.price_per_night;

  // Re-check availability and insert atomically
  const create = db.transaction(() => {
    if (!isRoomAvailable(room.id, checkInStr, checkOutStr)) return null;
    const info = db
      .prepare(
        `INSERT INTO bookings (user_id, room_id, check_in, check_out, guests, total_price)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, room.id, checkInStr, checkOutStr, guests, total);
    return info.lastInsertRowid;
  });

  const bookingId = create();
  if (!bookingId) {
    return res.status(409).json({ error: "Sorry, this room is already booked for those dates." });
  }

  const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId);
  res.status(201).json({ booking, nights });
});

router.get("/bookings/mine", requireAuth, (req, res) => {
  const bookings = db
    .prepare(
      `SELECT b.*, r.name AS room_name, r.type AS room_type, r.image_url AS room_image
       FROM bookings b JOIN rooms r ON r.id = b.room_id
       WHERE b.user_id = ?
       ORDER BY b.created_at DESC, b.id DESC`
    )
    .all(req.user.id);
  res.json({ bookings });
});

router.delete("/bookings/:id", requireAuth, (req, res) => {
  const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id);
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  if (booking.user_id !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ error: "You can only cancel your own bookings." });
  }
  if (booking.status === "cancelled") {
    return res.status(400).json({ error: "This booking is already cancelled." });
  }
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(booking.id);
  res.json({ message: "Booking cancelled." });
});

/* ---------- Admin ---------- */

router.get("/admin/bookings", requireAuth, requireAdmin, (req, res) => {
  const bookings = db
    .prepare(
      `SELECT b.*, r.name AS room_name, u.name AS guest_name, u.email AS guest_email
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       JOIN users u ON u.id = b.user_id
       ORDER BY b.created_at DESC, b.id DESC`
    )
    .all();
  res.json({ bookings });
});

router.get("/admin/stats", requireAuth, requireAdmin, (req, res) => {
  const rooms = db.prepare("SELECT COUNT(*) AS c FROM rooms WHERE active = 1").get().c;
  const guests = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'guest'").get().c;
  const confirmed = db
    .prepare("SELECT COUNT(*) AS c, COALESCE(SUM(total_price), 0) AS revenue FROM bookings WHERE status = 'confirmed'")
    .get();
  res.json({ rooms, guests, bookings: confirmed.c, revenue: confirmed.revenue });
});

function validateRoomBody(body) {
  const name = String(body.name || "").trim();
  const type = String(body.type || "").trim();
  const description = String(body.description || "").trim();
  const price = Number(body.price_per_night);
  const capacity = Number(body.capacity);
  const amenities = Array.isArray(body.amenities)
    ? body.amenities.join(",")
    : String(body.amenities || "");
  const imageUrl = String(body.image_url || "").trim();

  if (!name) return { error: "Room name is required." };
  if (!type) return { error: "Room type is required." };
  if (!(price > 0)) return { error: "Price must be greater than 0." };
  if (!Number.isInteger(capacity) || capacity < 1) return { error: "Capacity must be at least 1." };

  return {
    value: { name, type, description, price_per_night: price, capacity, amenities, image_url: imageUrl },
  };
}

router.post("/admin/rooms", requireAuth, requireAdmin, (req, res) => {
  const { error, value } = validateRoomBody(req.body);
  if (error) return res.status(400).json({ error });
  const info = db
    .prepare(
      `INSERT INTO rooms (name, type, description, price_per_night, capacity, amenities, image_url)
       VALUES (@name, @type, @description, @price_per_night, @capacity, @amenities, @image_url)`
    )
    .run(value);
  const room = db.prepare("SELECT * FROM rooms WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ room: formatRoom(room) });
});

router.put("/admin/rooms/:id", requireAuth, requireAdmin, (req, res) => {
  const existing = db.prepare("SELECT id FROM rooms WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Room not found." });
  const { error, value } = validateRoomBody(req.body);
  if (error) return res.status(400).json({ error });
  db.prepare(
    `UPDATE rooms SET name=@name, type=@type, description=@description,
       price_per_night=@price_per_night, capacity=@capacity, amenities=@amenities, image_url=@image_url
     WHERE id=@id`
  ).run({ ...value, id: Number(req.params.id) });
  const room = db.prepare("SELECT * FROM rooms WHERE id = ?").get(req.params.id);
  res.json({ room: formatRoom(room) });
});

router.delete("/admin/rooms/:id", requireAuth, requireAdmin, (req, res) => {
  const existing = db.prepare("SELECT id FROM rooms WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Room not found." });
  // Soft delete so past bookings keep their room reference
  db.prepare("UPDATE rooms SET active = 0 WHERE id = ?").run(req.params.id);
  res.json({ message: "Room removed." });
});

module.exports = router;
