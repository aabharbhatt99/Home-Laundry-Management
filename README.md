# Home Laundry Management (Home dues)

A mobile-first web app for the whole family. It keeps track of:

- **Laundry:** when you gave clothes and when they came back. It predicts what the bill should be from your price list, compares it with what he asks, records what you paid, and shows what is still owed.
- **Dry cleaning:** the shop, bill number, bill photo and ready date. It sends reminders until someone picks the clothes up, and gives you a **pickup slip link** you can WhatsApp to anyone.
- **Price lists:** separate lists for laundry and dry cleaning. Changing a price never changes old entries.
- **Payments:** pay a single bill, or use "Pay & settle" to clear several at once. A lump sum is split across the oldest bills first, and anything extra is kept as an advance.
- **Reminders:** a daily digest at the hour you choose, sent as a phone notification and/or Gmail email.
- **Family:** everyone signs in with one home passcode and picks their name. Each entry shows who added it.

The same code runs **at home on a Windows PC** or **on Cloudflare (free)**, so you can decide later.

---

## Automatic deploys (CI/CD)

This repository is connected to Cloudflare Workers Builds: every push to `main` builds and deploys the app to
`https://home-laundry-management.<your-subdomain>.workers.dev`. Build logs are in the Cloudflare dashboard →
Workers & Pages → home-laundry-management → Deployments. The database (D1 `home-dues`) and its data are kept between deploys.

## Option A — Run it at home (Windows PC)

1. Install **Node.js 20 or newer** from https://nodejs.org (the LTS version).
2. Unzip this folder, for example to `C:\home-dues`.
3. Open **Command Prompt** in that folder and run:
   ```
   npm install
   npm start
   ```
4. On the PC, open http://localhost:8787. The first time, it asks you to choose a home passcode and add family members.
5. On phones on the same Wi-Fi, open `http://<PC-IP>:8787`. To find the PC's IP address, run `ipconfig` and look for "IPv4 Address", e.g. `192.168.1.20`.
   - If Windows asks about the firewall, click **Allow** for private networks.
   - The PC needs to stay on. To start the app automatically, put a shortcut to a `start.bat` containing `cd /d C:\home-dues && npm start` in the Startup folder (Win + R → `shell:startup`).

Your data lives in `data\home-dues.db`. Copy that file now and then as a backup.

**Limitation at home:** phones only allow app notifications on `https://` sites, and a plain home address is `http://`. At home, use **Gmail reminders**. Notifications work fully on Cloudflare.

---

## Option B — Put it on Cloudflare (works anywhere, notifications work)

**Easiest (Windows):** install Node.js LTS from https://nodejs.org, then double-click **`deploy-cloudflare.bat`**.
It opens your browser to sign in to Cloudflare (free account), creates the database, uploads the app and prints your link.
On Mac/Linux: `npm install && npm run cloudflare`.

**Or by hand**, in this folder:

```
npm install
npx wrangler login
npx wrangler d1 create home-dues
```

The last command prints a `database_id`. Paste it into `wrangler.toml` in place of `PASTE-YOUR-D1-DATABASE-ID-HERE`, then run:

```
npx wrangler deploy
```

Wrangler prints your address, like `https://home-dues.<you>.workers.dev`. Open it, set the passcode and add the family. The tables are created automatically. An hourly check sends the reminder once a day at the hour you choose in the app.

To update later, run `npx wrangler deploy` again. Your data stays in D1.

---

## Turning on reminders

### Phone notifications (Cloudflare version)
Each person opens the app → ⚙ **Family & reminders** → **Turn on**.
- **Android:** works in Chrome straight away. You can also use "Add to Home screen".
- **iPhone (iOS 16.4+):** Safari → Share → **Add to Home Screen**. Open Home dues from the new icon, then tap Turn on.

### Gmail reminders (both versions)
The app sends email from one Gmail account (for example, yours) to every family member who has an email address and "Email reminders" ticked.

1. Go to https://console.cloud.google.com, create a project, and **enable the Gmail API**.
2. **APIs & Services → OAuth consent screen:** choose External and fill in the app name. Under **Audience**, add your Gmail as a test user, then **publish the app**. If you leave it in "Testing", Google expires the connection after 7 days.
3. **Credentials → Create credentials → OAuth client ID → Desktop app.** Copy the Client ID and Client secret.
4. Copy `.env.example` to `.env` and fill in `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`.
5. Run `npm run gmail-setup`, open the link it prints, and allow access. It saves `GMAIL_REFRESH_TOKEN` and `GMAIL_SENDER` into `.env`.
6. **Home version:** restart with `npm start`. **Cloudflare version:** store the four values as secrets:
   ```
   npx wrangler secret put GMAIL_CLIENT_ID
   npx wrangler secret put GMAIL_CLIENT_SECRET
   npx wrangler secret put GMAIL_REFRESH_TOKEN
   npx wrangler secret put GMAIL_SENDER
   ```
   Optionally also set `APP_URL`, which adds an "Open Home dues" link to the emails.

Use **Send me a test reminder now** in Settings to check it works.

### What the daily reminder includes
- Laundry that isn't back after its "remind if not back in" days (default 4)
- Dry cleaning that is ready: on the ready day, then every N days (default 2) until picked up
- Total to pay: whenever there's another reminder, plus every week on the day you choose (default Sunday)

---

## Files
```
src/app.js         all server routes (shared by both versions)
src/ledger.js      predicted amounts, balances, statuses, payment splitting
src/reminders.js   daily digest, email + notification delivery
src/node.js        home version entry (SQLite)
src/worker.js      Cloudflare version entry (D1 + hourly cron)
public/            the app itself (HTML/CSS/JS, installable, offline shell)
scripts/gmail-setup.js   one-time Gmail connection helper
```
