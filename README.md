# HotelHub

A complete hotel booking web app.

- **Backend:** Node.js + Express + SQLite (`better-sqlite3`), JWT login
- **Frontend:** plain HTML, CSS and JavaScript (no build step), served by the backend
- **No Supabase or cloud account needed.** The database is a local file created automatically.

## Run it in VS Code

1. Install **Node.js 18 or newer** from https://nodejs.org (LTS).
2. In VS Code: **File > Open Folder** and choose the `hotelhub` folder.
3. Open the terminal (`` Ctrl+` ``) and run:

```bash
npm install
npm start
```

4. Open http://localhost:3000

For auto-restart while editing the backend, use `npm run dev` instead of `npm start`.

## Logins

| Role  | Email               | Password   |
|-------|---------------------|------------|
| Admin | admin@hotelhub.com  | admin123   |
| Guest | create one with **Sign up** | |

Change the admin login and `JWT_SECRET` in the `.env` file before putting this online. Delete `backend/hotelhub.db` after changing the admin email or password so it is recreated.

## Features

- Browse rooms and search by dates, guests, room type and max price
- Rooms already booked for your dates are hidden from search results
- Sign up / log in, book a room, see and cancel your bookings
- Double-booking is blocked (a same-day checkout/check-in is allowed)
- Admin dashboard: stats, add / edit / remove rooms, view and cancel all bookings

## Project structure

```
hotelhub/
  package.json
  .env                  settings (port, secret, admin login)
  backend/
    server.js           starts the app, serves the frontend
    db.js               SQLite tables + sample rooms + admin user
    auth.js             JWT helpers and permission checks
    authRoutes.js       /api/auth/register, login, me
    apiRoutes.js        rooms, bookings, admin endpoints
  frontend/
    index.html
    css/style.css
    js/app.js           all pages (home, room, login, bookings, admin)
```

## API summary

| Method | Path | Who |
|--------|------|-----|
| POST | /api/auth/register, /api/auth/login | anyone |
| GET | /api/auth/me | logged in |
| GET | /api/rooms, /api/rooms/:id | anyone |
| POST | /api/bookings | logged in |
| GET | /api/bookings/mine | logged in |
| DELETE | /api/bookings/:id | owner or admin |
| GET | /api/admin/stats, /api/admin/bookings | admin |
| POST / PUT / DELETE | /api/admin/rooms(/:id) | admin |

## Troubleshooting

- **Port already in use:** change `PORT` in `.env`.
- **`npm install` fails on better-sqlite3:** make sure you are on Node 18 or newer (`node -v`).
- **Room photos blank:** the sample photos load from the internet; offline, a grey placeholder is shown.
- **Currency:** change `CURRENCY` at the top of `frontend/js/app.js`.
