# Database Documentation

## Collection Schema & Indexes

We use MongoDB (via Mongoose) to model data. Indexes are compiled programmatically on startup.

### Users

- **Indexes**:
  - `email` (unique index for quick lookup)
  - `role` (index for role-based lists)
  - `status` (index for state filtering)

### Events

- **Indexes**:
  - `slug` (unique index for URL route mapping)
  - `eventManager` (reference index)
  - `category` (reference index)
  - `isDeleted` (filter flag)
  - `startDate`/`endDate` (date query optimizations)

### Payments and tickets

- An order that waits for the payment is a payment with `status: "reserved"` and `holdUntil`. These tickets count as taken, so the last ticket cannot be paid two times.
- `status` goes `reserved` → `succeeded` → `refunding` → `refunded`, or `reserved` → `expired` / `cancelled`.
- A ticket has a `code` with 8 letters and numbers. The QR code contains only this code.
- The rules are in `backend/services/booking.js`.
