# SHIVAM BAKERY

Online ordering for a bakery: React + Tailwind frontend, Node + Express API, Supabase (PostgreSQL, Auth, Storage).

## Go live

### 1. Supabase
1. Create a project at supabase.com (choose a region near your customers, such as Mumbai).
2. SQL Editor: run `database/schema.sql`, then `database/seed.sql`. Run each once.
3. Authentication > Providers > Email: keep **Confirm email** on.
4. Authentication > URL Configuration: set Site URL to your website and add `https://YOUR-SITE/reset` and `https://YOUR-SITE/login/*` to Redirect URLs.
5. Authentication > SMTP: add your own mail provider. The built-in sender is for testing and is heavily rate limited.

### 2. Configure and run
```sh
cp server/.env.example server/.env    # fill in the values
npm run setup
npm run build
npm start                             # http://localhost:4000
```
Needs Node 20.11 or newer. One server serves both the site and the API.

### 3. First accounts
- Set long random `OWNER_INVITE_CODE` and `ADMIN_INVITE_CODE`, then register at `/register/admin` and `/register/owner`.
- Delivery staff register at `/register/delivery`; approve them in the Delivery tab.
- Owner > Settings: real address, phone, WhatsApp number, map latitude/longitude, UPI ID, charges.
- Owner > Products: replace the sample illustrations, prices and stock with your own.

### 4. Hosting
Use a host that runs a long-lived Node process (Render, Railway, Fly.io, a VPS) or the `Dockerfile`.
Do not use serverless hosting: a background job expires unpaid orders, reassigns deliveries and sends birthday messages.
Set `APP_URL` to the public HTTPS address and `TRUST_PROXY=1`. HTTPS is required for location sharing.
Run a single instance (login limits are kept in memory).

## Integrations
| Service | What to do | Without it |
|---|---|---|
| Razorpay | Add key id and secret. Add a webhook to `/api/webhooks/razorpay` for `payment.captured`, with the same secret as `RAZORPAY_WEBHOOK_SECRET`. Test with test keys; live keys need Razorpay KYC. | The Razorpay button is hidden |
| Direct UPI QR | Enter your UPI ID in Settings. The customer types the reference number and **you check your UPI app before verifying**. | Option hidden |
| Email | Resend API key and verified sender domain | No order emails (in-app only) |
| WhatsApp | Meta WhatsApp Business account, phone number ID, permanent token, and an approved template with two body variables | No WhatsApp messages; the chat link still works |
| Google Maps | Nothing: uses map links and embeds, no API key | - |

## Behaviour worth knowing
- Menu times are informational unless you switch on "Only allow orders within category serving hours".
- Drivers are offered orders when preparation starts, nearest to the bakery first. Offers lapse after 2 minutes.
- Drivers must keep the dashboard open on their phone; browsers do not share location in the background.
- Customer tracking refreshes every 10 seconds.
- Refunds are made by you in Razorpay or your UPI app, then marked in Admin > Payments.
- Uploaded images are in a public bucket under random names.
- Razorpay covers UPI and QR inside its own checkout.

## Backups and policies
Supabase paid plans take daily backups; otherwise schedule `scripts/backup.sh` (database only, not images).
The privacy, terms and refund pages are starting drafts: have them reviewed. A food business in India also needs FSSAI registration,
and may need GST invoices, which the receipt does not produce.

## Tests
```sh
bash test/setup.sh                 # temporary local PostgreSQL 16 on port 5499 (Linux)
cd server && node test.mjs         # API, permissions and database policies
```
The tests use imitation Supabase services. `server/test.mjs` runs against whichever `pg` package is installed
(the real one after `npm install`). `test/ui.mjs` is a browser walkthrough: start `node test/dev-server.mjs`
on a fresh test database, then run it with Playwright installed.
