# API Documentation

The backend service is structured using a feature-based modular architecture under the `/api` route.

## Authentication (`/api/auth`)

- `POST /register`: Registers a new user.
- `POST /login`: Log in and retrieve JWT tokens.
- `POST /refresh`: Refresh short-lived access token.
- `GET /me`: Retrieves current user profile.

## Events (`/api/events`)

- `GET /`: Lists all events (with filters and search queries).
- `POST /request`: Creates an event approval request.
- `GET /managed`: Fetch events managed by the current user.
- `PUT /:eventId`: Update event details.
- `PATCH /:eventId/cancel`: Cancel an event (its host or an admin). All paid orders are refunded in Stripe. The answer has `refunded` and `waiting`; waiting refunds are tried again every 10 minutes.
- `GET /:eventId/guests`: Guest list for the door (host or admin).
- `POST /:eventId/check-in` `{ code }`: Let a guest in. `result` is `ok`, `used`, `cancelled`, `other` or `unknown`.
- `DELETE /:eventId/check-in/:ticketId`: Undo a check-in.

## Payments (`/api/payments`)

- `POST /create-checkout-session`: Prepares a Stripe payment checkout session.
- `POST /session/:sessionId/release`: The buyer stopped. The tickets are free again.
- `GET /tickets`: Tickets of the current user.
- `GET /tickets/session/:sessionId`: Tickets of one order. The session id is the secret.
- `POST /tickets/session/:sessionId/claim`: Put the tickets of a guest into the current account.
- `POST /tickets/send` `{ email }`: Send the links of all coming tickets to this email.
- `POST /webhook`: Dynamic Stripe webhook receiver.
