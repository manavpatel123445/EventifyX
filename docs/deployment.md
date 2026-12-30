# Deployment Documentation

## Production Deployment Checklist

1. **Environment Variables**: Make sure all critical env vars are set in your platform environment (Render, AWS, Heroku).
2. **MongoDB Connection Pool**: Ensure `maxPoolSize` and connection options are tuned for high load.
3. **Redis Setup**: Configure a persistent Redis instance for BullMQ and rate-limiting.
4. **Stripe webhook setup**: Set up and point Stripe webhooks to `https://<your-domain>/api/payments/webhook` with signature checking.

5. **Node 20.19 or newer** (Mongoose 9 needs it).
6. **MongoDB must be a replica set** (Atlas is one), because orders use transactions.
7. **Emails**: set `BREVO_API_KEY` and `MAIL_FROM`, or the `SMTP_…` values. Without them buyers get no emails; everything else works.
   - The free plan of Render blocks SMTP, so use Brevo there.
   - `MAIL_FROM` must be a verified sender in Brevo, for example `EventifyX <you@gmail.com>`. Brevo changes the visible address of free senders like Gmail. With your own domain it stays, and fewer emails go to spam.
   - Brevo can block server addresses it does not know (Settings > Security > Authorized IPs). Render can change the address of the server, so turn this blocking off or add the addresses of Render.
   - The log says at the start which way is used.

## Build and Start Commands

```bash
# Build
npm run build

# Start
npm start
```
