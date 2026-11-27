const path = require("path");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const db = new Database(path.join(__dirname, "hotelhub.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'guest',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_per_night REAL NOT NULL,
    capacity INTEGER NOT NULL,
    amenities TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    check_in TEXT NOT NULL,
    check_out TEXT NOT NULL,
    guests INTEGER NOT NULL,
    total_price REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

function seed() {
  const roomCount = db.prepare("SELECT COUNT(*) AS c FROM rooms").get().c;
  if (roomCount === 0) {
    const insert = db.prepare(
      `INSERT INTO rooms (name, type, description, price_per_night, capacity, amenities, image_url)
       VALUES (@name, @type, @description, @price_per_night, @capacity, @amenities, @image_url)`
    );
    const rooms = [
      {
        name: "Cozy Standard Room",
        type: "Standard",
        description: "A comfortable room with a queen bed, ideal for solo travellers or couples.",
        price_per_night: 60,
        capacity: 2,
        amenities: "WiFi,TV,Air conditioning,Breakfast",
        image_url: "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=800",
      },
      {
        name: "Deluxe King Room",
        type: "Deluxe",
        description: "Spacious room with a king bed, work desk and city views.",
        price_per_night: 110,
        capacity: 3,
        amenities: "WiFi,TV,Air conditioning,Mini bar,Breakfast",
        image_url: "https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=800",
      },
      {
        name: "Family Suite",
        type: "Suite",
        description: "Two bedrooms and a living area, perfect for families.",
        price_per_night: 180,
        capacity: 5,
        amenities: "WiFi,TV,Air conditioning,Kitchenette,Breakfast",
        image_url: "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=800",
      },
      {
        name: "Executive Suite",
        type: "Suite",
        description: "Luxury suite with a lounge, jacuzzi and private balcony.",
        price_per_night: 260,
        capacity: 2,
        amenities: "WiFi,TV,Air conditioning,Jacuzzi,Balcony,Breakfast",
        image_url: "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800",
      },
      {
        name: "Budget Single Room",
        type: "Standard",
        description: "Simple, clean single room at a great price.",
        price_per_night: 35,
        capacity: 1,
        amenities: "WiFi,Fan",
        image_url: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=800",
      },
      {
        name: "Garden View Deluxe",
        type: "Deluxe",
        description: "Quiet deluxe room overlooking the hotel gardens.",
        price_per_night: 125,
        capacity: 3,
        amenities: "WiFi,TV,Air conditioning,Garden view,Breakfast",
        image_url: "https://images.unsplash.com/photo-1566665797739-1674de7a421a?w=800",
      },
    ];
    const tx = db.transaction((list) => list.forEach((r) => insert.run(r)));
    tx(rooms);
  }

  const adminEmail = (process.env.ADMIN_EMAIL || "admin@hotelhub.com").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "admin123";
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
  if (!existing) {
    db.prepare(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')"
    ).run("Administrator", adminEmail, bcrypt.hashSync(adminPassword, 10));
  }
}

seed();

module.exports = db;
