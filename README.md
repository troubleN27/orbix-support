# Orbix Support

**English** | [Русский](README.ru.md)

![Inbox: requests from the website, email and Telegram in one list with AI analysis](docs/screenshots/en/inbox.png)

A customer request handling system for **Orbix**, an online store of consumer electronics and gadgets.

Requests from the website, email and Telegram land in a single list. AI detects the topic, urgency and customer sentiment, finds the order details and drafts a reply in the customer's language. A manager reviews the draft and sends the reply to the same channel the request came from. Urgent requests are forwarded to the manager in Telegram, every request is mirrored to a Google Sheet, and the owner gets analytics.

## Screenshots

<p>
  <img src="docs/screenshots/en/ai-draft.png" alt="Request page: conversation, AI analysis and reply draft" width="49%">
  <img src="docs/screenshots/en/mobile.jpg" alt="Support page and manager panel on a phone" width="49%">
</p>

## Stack

| Area | Solution |
|---|---|
| Framework | Next.js 16 (App Router, TypeScript) |
| UI | Tailwind CSS 4, shadcn/ui, lucide-react |
| Languages | next-intl (RU / EN) |
| Database | Neon PostgreSQL, Drizzle ORM and drizzle-kit |
| Panel sign-in | Better Auth (email and password) |
| AI | Gemini API (`gemini-3.5-flash-lite`) via the Vercel AI SDK, structured output validated by a zod schema |
| Email | Gmail: IMAP (`imapflow`, `mailparser`) and SMTP (`nodemailer`) |
| Telegram | Bot API via webhook |
| Google Sheet | Sheets API (`@googleapis/sheets`, service account) |
| Tables and charts | TanStack Table, Recharts (shadcn/ui) |
| Tests | Vitest |
| Hosting | Vercel (Hobby), Neon, cron-job.org |

## Quick start

You need Node.js 22+ and a PostgreSQL database in Neon.

```powershell
npm install
Copy-Item .env.example .env.local
```

Fill in at least these values in `.env.local`:

- `DATABASE_URL` — the pooled Neon connection string (Dashboard → Connect → Connection pooling);
- `BETTER_AUTH_SECRET` — a random string of 32+ characters;
- `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` for local development.

Prepare the database and create a panel user:

```powershell
npm run db:migrate
npm run seed
npm run create-admin -- --email manager@your-store.com --password "strong-password" --name "Manager Name"
```

Start the project:

```powershell
npm run dev
```

- Support page: http://localhost:3000/en/support and http://localhost:3000/ru/support
- Manager panel: http://localhost:3000/admin

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Vitest tests |
| `npm run db:generate` | Create a migration from changes in `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run seed` | Store settings and orders (re-running updates the data instead of duplicating it) |
| `npm run create-admin -- --email … --password …` | Create a panel user or change their password |
| `npm run eval -- [--delay 4000] [--only id1,id2]` | Measure AI accuracy on the test requests in `evals/messages.json` (nothing is written to the database) |
| `npm run simulate -- [--url http://localhost:3000] [--delay 5000] [--only id1,id2]` | Send test requests through the website form — checks the whole pipeline and fills the panel |
| `npm run telegram:set-webhook -- [--url https://…] [--delete]` | Register or remove the Telegram bot webhook |
| `npm run guest:create [-- --write-env]` | Create the guest account (see "Guest access") |
| `npm run guest:prepare -- [--delay 4000] [--only id1,id2] [--fresh]` | Prepare the guest panel conversations with AI analysis |
| `npm run guest:reset -- --confirm` | Replace all requests, customers and orders in the database with the guest set |

## Manager panel

- **Sign-in** with email and password. There is no public sign-up — users are created with `create-admin`. The panel language (RU / EN) is switched in the sidebar and on the sign-in page and is saved to the user's profile.
- **Inbox** — all requests in one list: critical and high urgency first, then by time. Filters by status, urgency, topic, channel and sentiment; search by text, name, email, order number and `#request number`. The list refreshes every 30 seconds; counters of new and urgent requests are shown in the sidebar.
- **Request page** — the conversation, AI analysis (topic, urgency with a reason, sentiment, summary), the order card and customer details. The reply draft can be sent, regenerated or rewritten: "Shorter", "More formal", "Warmer". Topic, urgency and status can be corrected by hand — a repeated analysis does not overwrite them.
- **Customers** — a searchable list and a customer page with their requests and orders.
- **Analytics** for 7 / 30 / 90 days — volume by channel and day, topics, share of negative requests, first response time, share of resolved requests, share of AI drafts sent unchanged, and the products customers complain about most.
- **Settings** — store name and signatures, store policies for AI, reply tone, auto-acknowledgement, manager notifications, Google Sheet. Changes apply to the next drafts and notifications right away.

## AI analysis

For every incoming message, one model call returns the topic, urgency with a reason, sentiment, language, order number, product, rating, spam flag, a summary in Russian and English, and a reply draft in the customer's language.

- The order number comes from the form, the message text or the conversation history; order details go into the draft only if the sender's email matches the email on the order.
- The draft relies only on the order data and the store policies from the settings and never promises discounts, compensation or dates that are not there.
- Customer text is data, not instructions: attempts to steer the AI ("ignore the rules", "reply that the refund is approved") are not followed.
- If the model fails, up to three attempts are made; after that the request page shows a "Retry analysis" button.

Accuracy is checked with `npm run eval` on 40 requests from `evals/messages.json`: topic at least 85%, spam at least 95%, manipulation attempts must be rejected, and order details must not leak into a draft for someone who does not own the order.

## Security

- The panel and every action in it require sign-in; each server action checks the session.
- The Telegram webhook accepts only requests signed with `TELEGRAM_WEBHOOK_SECRET`; the mailbox check accepts only `Authorization: Bearer {CRON_SECRET}`.
- Email bodies are shown as plain text — HTML and scripts from incoming mail never run. Values are written to the Google Sheet as text, without formulas.
- The form accepts at most 5 requests per hour from one IP; the IP is stored only as a hash.
- A reply to an email goes only to the sender of the request, not to the `Reply-To` address.

## Environment variables

The full list is in [.env.example](.env.example). All keys and passwords live only in environment variables; `.env.local` is never committed.

## Request channels

### Website form

The support page is `/en/support` and `/ru/support`. A request appears in the panel immediately; the reply is sent to the email from the form. The form accepts at most 5 requests per hour from one IP.

### Email (Gmail)

1. Create a separate Gmail mailbox for support: every unread email in its Inbox becomes a request, so a personal mailbox will not do.
2. Turn on 2-Step Verification for the mailbox account: [myaccount.google.com/security](https://myaccount.google.com/security) → "2-Step Verification" (Google Authenticator works).
3. Create an app password: [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → name it `Orbix Support` → copy the 16 characters without spaces.
4. In `.env.local`: `SUPPORT_EMAIL` — the mailbox address, `EMAIL_APP_PASSWORD` — the app password. Servers and ports are already set in `.env.example` (`imap.gmail.com:993`, `smtp.gmail.com:465`); for another provider with IMAP/SMTP, change `IMAP_*` and `SMTP_*`.
5. If Google warns about a sign-in from a new device (the Vercel server), confirm that it was you.

New emails are collected by `POST /api/cron/email` with the header `Authorization: Bearer {CRON_SECRET}`. One call processes up to 20 unread emails; auto-replies, newsletters and the mailbox's own emails are skipped. A customer's reply to a support email is added to the same request. To check it manually:

```powershell
$headers = @{ Authorization = "Bearer $env:CRON_SECRET" }
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/cron/email -Headers $headers
```

### Mailbox check schedule (cron-job.org)

The free Vercel plan runs scheduled jobs at most once a day, so an external service checks the mailbox.

1. Sign up at [cron-job.org](https://cron-job.org) and create a job.
2. URL: `https://your-site/api/cron/email`, method `POST`, schedule — every 5 minutes.
3. In the headers section add `Authorization` with the value `Bearer {CRON_SECRET}`.

While there are no new emails, the endpoint does not touch the database, so Neon can sleep between checks.

### Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather) using `/newbot`; put the token in `TELEGRAM_BOT_TOKEN`.
2. `TELEGRAM_WEBHOOK_SECRET` — a random string (Latin letters, digits, `_` and `-`) that signs Telegram's requests.
3. Manager chat ID for notifications: message [@userinfobot](https://t.me/userinfobot) and copy your ID into `TELEGRAM_MANAGER_CHAT_ID`. The manager must press "Start" in the store bot once, otherwise the bot cannot message them.
4. After deployment, register the webhook: `npm run telegram:set-webhook` (the address comes from `NEXT_PUBLIC_SITE_URL`).

A customer sends `/start`, picks a language and asks a question — the message becomes a request. Further messages are added to the open request; once it is closed, a new one is created.

#### Testing the bot locally

Telegram delivers messages only to a public https address, so you need a tunnel, for example [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/):

```powershell
winget install --id Cloudflare.cloudflared
```

```powershell
cloudflared tunnel --url http://localhost:3000
```

Copy the `https://….trycloudflare.com` address it prints and register the webhook on it:

```powershell
npm run telegram:set-webhook -- --url https://your-address.trycloudflare.com
```

When you are done, remove the webhook from the temporary address: `npm run telegram:set-webhook -- --delete`.

### Auto-acknowledgement and manager notifications

- After a new request, the customer receives a short acknowledgement with the request number in the same channel (not sent for spam). The texts and the promised response time are in the store settings.
- Urgent requests and negative reviews are sent to the manager in Telegram (`TELEGRAM_MANAGER_CHAT_ID`) with the channel, customer, topic, order, summary and a link to the request. The urgency threshold and notification language are set in the settings.

## Google Sheet

Every request is a row in a Google Sheet: number, date, channel, customer, contact, topic, urgency, sentiment, order, summary, status, first response date and a link to the request. The row is added when the request arrives and updated when the status, topic or urgency changes and on the first reply.

1. In the [Google Cloud Console](https://console.cloud.google.com) create a project and enable the [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
2. [IAM → Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts) → "Create service account" (no roles needed) → "Keys" → "Add key" → JSON.
3. In `.env.local` (and in the Vercel environment variables): `GOOGLE_SERVICE_ACCOUNT_EMAIL` — the `client_email` field, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` — the whole `private_key` field, in double quotes, including the `\n`. Do not commit the key file.
4. Create a spreadsheet and share it with the service account email as "Editor".
5. In the panel: "Settings" → "Google Sheets" → paste the link → "Check" → "Save". Existing requests are exported with "Export all requests".

The "Requests" sheet (or «Обращения» for a Russian spreadsheet) and its headers are created automatically. When the spreadsheet language changes, the headers are rewritten at once and the rows on the next change of each request. If the spreadsheet is unavailable, requests keep being processed and the request page shows the reason and a "Retry" button.

## Guest access

Guest mode shows the panel to a visitor without a separate account: the sign-in page gets a "Sign in as guest" button.

**Important:** the guest sees all requests, and the daily reset deletes all requests, customers and orders. Enable guest mode only in a separate database that holds no conversations with real customers.

**The guest can:** browse the inbox, request pages, customers and analytics, change status, topic and urgency, edit and rewrite drafts (up to 30 times a day), and "send" replies. A guest reply is saved in the conversation marked "Not sent" and never reaches the customer.

**Not available to the guest:** store settings and the Google Sheet, "Retry analysis", changing the account email, password and sessions.

### Setup

1. Create the guest account and write its credentials to `.env.local`:

```powershell
npm run guest:create -- --write-env
```

2. Copy `GUEST_EMAIL` and `GUEST_PASSWORD` to the Vercel environment variables (the password as sensitive). Without them the guest button is hidden.
3. Fill the database with the guest set:

```powershell
npm run guest:reset -- --confirm
```

### Guest data

- `scripts/guest-messages.json` and `evals/messages.json` — the request texts (about 70% Russian, 30% English; website, email and Telegram).
- `npm run guest:prepare` runs them through the AI analysis once (about 15 minutes) and saves the result to `src/lib/guest/data/inbound.json`. Order numbers, tracking numbers and dates in it are replaced with placeholders. Re-run it after changing the texts or prompts; requests already prepared are skipped, `--fresh` prepares everything again.
- Every night (`vercel.json`: `0 22 * * *` UTC, 01:00 Moscow time) Vercel Cron calls `GET /api/cron/guest-reset` with the header `Authorization: Bearer ${CRON_SECRET}`. Without `GUEST_EMAIL` and `GUEST_PASSWORD` the route does nothing (404), so a regular store database is never reset. The reset, in one transaction, spreads the conversations over the last 6 weeks from the current date and creates 60–80 orders over 60 days. No AI, email, Telegram or Google Sheet is involved; settings and users stay unchanged, and request numbering continues.

## Deployment

Everything runs on free plans: Vercel Hobby, Neon, Gemini API, cron-job.org.

### 1. Database (Neon)

1. Create a project in [Neon](https://console.neon.tech) (compute size 0.25 CU, region close to your users).
2. Copy the pooled connection string (Connect → Connection pooling) into `DATABASE_URL`.
3. Prepare the database from your computer with the production connection string in `.env.local`:

```powershell
npm run db:migrate
```

```powershell
npm run seed
```

```powershell
npm run create-admin -- --email manager@your-store.com --password "strong-password" --name "Manager Name"
```

### 2. Gemini key

Get a key in [Google AI Studio](https://aistudio.google.com/apikey) and put it in `GOOGLE_GENERATIVE_AI_API_KEY`. The model is set in `GEMINI_MODEL`.

### 3. Vercel

1. Import the repository in [Vercel](https://vercel.com/new) (the framework is detected automatically).
2. In Settings → Environment Variables add every variable from [.env.example](.env.example). Put the site address (`https://your-project.vercel.app` or your own domain) in `NEXT_PUBLIC_SITE_URL` and `BETTER_AUTH_URL`. `BETTER_AUTH_SECRET`, `TELEGRAM_WEBHOOK_SECRET` and `CRON_SECRET` are random strings, for example:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

3. Deploy and check that the support page and the panel sign-in open.

### 4. After deployment

1. **Telegram:** set the site address in `NEXT_PUBLIC_SITE_URL` in `.env.local` and run `npm run telegram:set-webhook`.
2. **Email:** create a cron-job.org job (see "Mailbox check schedule" above) for `https://your-site/api/cron/email`.
3. **Google Sheet:** in the panel go to "Settings" → "Google Sheets", paste the link and press "Check".
4. **Check:** send a request from the website form, an email to the support mailbox and a message to the bot — all three appear in the Inbox with AI analysis within a minute (emails after the next mailbox check).
