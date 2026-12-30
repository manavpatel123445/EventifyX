# Put EventifyX V2 online

Do one step, then ask for a check. Never put a key in a chat, in a file of this project or in GitHub. Keys go only into Render: service `eventifyx-backend` > Environment.

The live address of the website is `https://eventify-x-wqka.vercel.app`, and of the server `https://eventifyx-backend.onrender.com`.

## 1. Database (MongoDB Atlas)

1. Open cloud.mongodb.com. If the cluster is paused, press **Resume**. If there is none, make a free one.
2. **Network Access**: add `0.0.0.0/0`. Render changes its address, so all addresses must be allowed. The password protects the database, so use a long one.
3. **Database Access**: make a new user with a long password and the role "Read and write to any database".
4. **Connect > Drivers**: copy the address. Put the password in it, and write `eventifyx` before the `?`:
   `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/eventifyx?retryWrites=true&w=majority`
5. On Render, change `MONGODB_URL` to this address and save.

Check: `/api/events` answers with 200.

## 2. Stripe, in test mode

Keep test mode while the events are examples. Then nobody can pay real money for them.

1. In the test mode of Stripe, copy the secret key. It starts with `sk_test_`. On Render: `STRIPE_SECRET_KEY`.
2. Add a webhook with the address `https://eventifyx-backend.onrender.com/api/payments/webhook` and two events: `checkout.session.completed` and `checkout.session.expired`.
3. Copy its signing secret. It starts with `whsec_`. On Render: `STRIPE_WEBHOOK_SECRET`.

## 3. Emails (Brevo) and the last settings

1. In Brevo, verify your email as a sender and make an API key.
2. On Render, set:

| Name | Value |
|---|---|
| `BREVO_API_KEY` | the key |
| `MAIL_FROM` | `EventifyX <your email>` |
| `CLIENT_URL` | `https://eventify-x-wqka.vercel.app` |
| `NODE_VERSION` | `22.12.0` |

`JWT_SECRET`, `JWT_REFRESH_SECRET` and the three `CLOUDINARY_...` values are there already.

## 4. Put V2 online

Merge `v2-design` into `main`. Render and Vercel then build the new server and the new website.

Check: `/health` shows `"database":"up"`, `"payments":"test"`, `"paymentMessages":true`, `"emails":"brevo"` and the right website.

To go back: on Vercel use **Instant Rollback**, and on Render **Rollback** to the deploy before.

## 5. Admin and example events

In the Terminal, in the folder `backend`. The database address is asked for and not saved:

```zsh
read -rs "MONGODB_URL?Database address: "; export MONGODB_URL
ADMIN_EMAIL=you@example.com npm run create-admin
SITE_URL=https://eventify-x-wqka.vercel.app npm run seed-events
```

The first command shows the admin password one time. Close the Terminal tab after it.

## 6. Test order

Buy one ticket with the test card `4242 4242 4242 4242`, any later date and any 3 numbers. Then look for the ticket, the email and the QR code, scan it on the door page, and cancel the event to test the refund.

## Good to know

The free plan of Render stops the server when nobody uses it. The first visit then waits about 20 to 60 seconds, and reminders can come late. A paid plan removes this.
