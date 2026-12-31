# Snip – URL Shortener

A simple and powerful URL shortener built with **Node.js, Express and SQLite**. Create short links, track clicks, view analytics and generate QR codes.

## Features

- **Short Links:** Generate random or custom short URLs.
- **Link Expiry:** Set optional expiration dates for links.
- **Click Analytics:** Track clicks over time.
- **Detailed Statistics:** View referrers, devices, browsers and operating systems.
- **QR Codes:** Generate QR codes in PNG and SVG formats.
- **Bot Detection:** Track automated traffic separately from regular visitors.
- **Privacy-Friendly:** IP addresses are not stored.

## Requirements

Before getting started, make sure you have:

- [Node.js](https://nodejs.org/) version 22.13 or newer
- npm (included with Node.js)
- Git (optional, for cloning the repository)

## Installation

**1. Download the project**

Clone the repository using Git:

```bash
git clone https://github.com/PrithwishDutta/URLShortener.git
cd URLShortener
```

Alternatively, download the repository as a ZIP file from GitHub and extract it.

**2. Install dependencies**

Open a terminal in the project folder and run:

```bash
npm install
```

**3. Start the application**

```bash
npm start
```

**4. Open Snip**

Visit the following address in your browser:

http://localhost:3000

That's it! Snip is now running on your computer.

*Note: Node.js may display a warning about SQLite being experimental. This is expected.*

## Configuration

Snip supports the following environment variables:

| Variable | Description |
|---|---|
| `ADMIN_PASSWORD` | Password required for public access. Without it, the application only listens on your local computer. |
| `BASE_URL` | Public address used when generating short links and QR codes. |
| `TRUST_PROXY` | Set to `1` when running behind a hosting platform's proxy or nginx. |
| `PORT` | Port on which the application runs. Default: `3000`. |
| `DB_FILE` | SQLite database file location. Default: `data/links.db`. |

## Deployment

Want to make your short links accessible to everyone?

You can deploy Snip using platforms such as:

- [Render](https://render.com/)
- [Railway](https://railway.com/)
- A VPS or your own server

For deployment:

1. Upload or connect your GitHub repository.
2. Set the build command to `npm install`.
3. Set the start command to `npm start`.
4. Configure the required environment variables.
5. Enable HTTPS.
6. Configure a persistent disk for the `data/` directory.

**Important:** Make sure your `BASE_URL` is set to your public domain before generating QR codes. Also, use persistent storage for `data/` to prevent your links and analytics from being lost during redeployment.

## Running Tests

To run the project's tests:

```bash
npm test
```

---

**Built with Node.js, Express and SQLite.**
