# Snip: URL shortener

Short links with click analytics and QR codes. Node.js, Express and SQLite.

## Run it

You need Node.js 22.13 or newer.

    npm install
    npm start

Open http://localhost:3000. Node may print a warning that SQLite is experimental.

## Features

- Random or custom short codes, with optional expiry
- Clicks per day, referrers, devices, browsers, operating systems, QR scans vs link clicks
- QR codes as PNG or SVG
- Bots are counted separately (detected from the user agent, so approximate)
- No IP addresses are stored

## Put it online

The short links only work for other people once the app is on a public server.

| Variable         | Purpose |
|------------------|---------|
| `ADMIN_PASSWORD` | Required for public access. Without it the app only listens on your computer. |
| `BASE_URL`       | Your public address, e.g. `https://go.example.com`. Used in links and QR codes. |
| `TRUST_PROXY`    | Set to `1` behind a hosting platform's proxy or nginx. |
| `PORT`           | Default 3000. |
| `DB_FILE`        | Default `data/links.db`. |

On a host such as Render, Railway or a VPS: build with `npm install`, start with `npm start`,
set the variables above, serve over HTTPS, and keep `data/` on a **persistent disk**.
Otherwise your links are lost on each redeploy.

Set `BASE_URL` before printing any QR codes, because the address is baked into them.

## Test

    npm test
