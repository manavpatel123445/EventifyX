# Deployment Documentation

## Production Deployment Checklist

1. **Environment Variables**: Make sure all critical env vars are set in your platform environment (Render, AWS, Heroku).
2. **MongoDB Connection Pool**: Ensure `maxPoolSize` and connection options are tuned for high load.
3. **Redis Setup**: Configure a persistent Redis instance for BullMQ and rate-limiting.
4. **Stripe webhook setup**: Set up and point Stripe webhooks to `https://<your-domain>/api/payments/webhook` with signature checking.

5. **Node 20.19 or newer** (Mongoose 9 needs it).
6. **MongoDB must be a replica set** (Atlas is one), because orders use transactions.
7. **Emails**: set the `SMTP_…` values, or buyers get no emails. Everything else works without them.

## Build and Start Commands

```bash
# Build
npm run build

# Start
npm start
```
