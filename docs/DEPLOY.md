# Going live

Uses a **new** Supabase project and a separate Vercel project. The brief asks for a new Vercel account; sign-up needs a second phone number, so this goes in an existing account. Allow about half an hour.

## 1. Supabase

1. Create the project in the **Mumbai** region, to match `vercel.json`. If you prefer another region, change `regions` there too.
2. Copy the **Transaction pooler** connection string (Connect button). Put the database password into it.
3. From the project's API settings, copy the project URL and the secret (service role) key.

The secret key bypasses every rule in the database. It belongs in environment variables only.

## 2. Fill the database

Add these to `.env.local`, then run `npm run setup`:

```
DATABASE_URL=...
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

It creates the tables, the private file bucket, the catalogue, the demo accounts and the demo jobs. It is safe to run again. Remove `DATABASE_URL` afterwards to work locally again.

## 3. Vercel

1. Create the project from this folder.
2. Add the same three variables, plus `SITE_URL` with the final address (`https://...`, no trailing slash).
3. Deploy.

Leave the `DEMO_` passwords off Vercel. Only the setup script needs them.

## 4. Optional services

| Service | Variables | Notes |
|---|---|---|
| Stripe, test mode | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Webhook address: `/api/payments/webhook`. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded` |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM` | Verify the sending domain first. Without it, messages are listed in Admin > Emails |

## 5. Check it

```bash
node scripts/smoke.mjs   https://your-address
node scripts/journey.mjs https://your-address   # only while Stripe is not connected. It adds test jobs
```

Admin > Settings shows which services are connected. Vercel calls `/api/health` daily, which stops a free Supabase project from pausing.
