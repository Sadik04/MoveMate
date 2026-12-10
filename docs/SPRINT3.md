# Sprint 3 (Week 3): Booking, Payment & Requests

**Scrum Master:** Syed Mohammad Zubaer Abdullah
**Product Owner:** Intisar Tahmid Naheen
**Committed:** 18 story points

| Item | Story | Points |
|---|---|---|
| PB-05 | Book relocation request | 5 |
| PB-06 | Online advance payment | 8 |
| PB-07 | Manage incoming requests | 5 |

## How a booking moves through the system

```
Customer books (C7) ──► PENDING · "Awaiting payment" ──► agency sees it in Requests (A2)
        │
        ├─ pays 20% advance online (bKash / Nagad / card) ──► payment PAID, booking CONFIRMED
        ├─ chooses cash on delivery ─────────────────────────► booking CONFIRMED
        └─ payment fails ──► booking stays PENDING, customer can retry
                                         │
Agency (A2): Accept ──► "Accepted by agency" + customer notified
             Reject (reason required) ──► CANCELLED, advance refunded, customer notified with the reason
```

The apps show one **stage** for each booking:

| Stage | Meaning |
|---|---|
| Awaiting payment | Booked, but no payment yet |
| Confirmed · waiting for agency | Paid (or cash on delivery), and the agency hasn't answered yet |
| Accepted by agency | The agency accepted. The truck and driver are assigned in Sprint 4. |
| Declined by agency | Rejected with a reason. Any advance is refunded. |

## Acceptance criteria and where they are met

| Item | Acceptance criterion | Where | Test (`server/tests/booking.test.js`) |
|---|---|---|---|
| PB-05 | Date, time, addresses and contact number are mandatory | `server/src/utils/bookingValidation.js`, screen C7 | "date, time, addresses and phone are required" |
| PB-05 | The booking is saved as PENDING and sent to the agency | `POST /api/bookings` (notifies agency staff) | "a booking is saved as pending…" |
| PB-05 | The booking appears under My Bookings | `GET /api/bookings`, My bookings page/screen | "the booking appears under My Bookings…" |
| PB-06 | bKash / card payment through a gateway sandbox | `server/src/services/paymentGateway.js` | "bKash with a wrong PIN fails…" |
| PB-06 | Success marks the payment PAID and the booking CONFIRMED | `POST /api/bookings/:id/pay` | "a successful payment marks it PAID…" |
| PB-06 | Failure keeps the booking pending with a retry option; cash on delivery is available | Same endpoint | "a declined card keeps the booking pending…", "cash on delivery…" |
| PB-07 | Incoming requests are shown in real time | Requests page refreshes every 5 s and highlights new ones | "new requests show up for the agency…" |
| PB-07 | Accept or reject with a single action | `POST /api/agency/requests/:id/accept` and `…/reject` | "accepting is a single action…" |
| PB-07 | Rejection needs a reason, and the customer is notified | Reject endpoint + `notifications` table | "rejecting needs a reason, refunds…" |

**Extra rules built in:**
- The price is always recalculated on the server, so the app can't change it.
- An agency can't see or answer another agency's requests.
- Bookings without a truck assigned yet still count against the agency's trucks. A fully booked agency is no longer offered for that day.

## Sandbox payment (no real money)

Real bKash and card gateways need merchant accounts and credentials. This sprint uses a **sandbox gateway** with the same interface as the UML class diagram (`charge`, `refund`), so a real `BkashGatewayAdapter` can replace it later without changing the booking logic.

| Method | Approved | Fails |
|---|---|---|
| bKash / Nagad | Any valid BD number + PIN **12345** | PIN **00000** = low balance; any other PIN = wrong PIN |
| Card | **4242 4242 4242 4242**, any future expiry, any 3-digit CVC | **4000 0000 0000 0002** = declined |
| Cash on delivery | Always. The booking is confirmed and the full amount is paid on moving day. | – |

PINs and full card numbers are **never stored**. Only the transaction ID, and for cards the last 4 digits, are saved.

## Sprint Review demo script

1. **Customer, web:**
   1. Get an instant estimate: **Dhanmondi → Gulshan, 1 BHK**.
   2. Click **Find movers**, then **Select** on Shifty Movers. Log in as **Customer**.
2. **Booking form (C7):** press **Confirm** with the addresses empty to show the required-field errors. Then fill them in, pick **10:30**, and confirm.
3. **Payment (C8):**
   1. Pay by card **4000 0000 0000 0002**. It's declined, and the booking stays saved.
   2. Switch to **bKash**, enter any number and PIN **12345**. Payment succeeds and the booking is confirmed.
4. **Agency:** in a second browser window (or a private window), log in as **Agency** and open **Requests**. The new booking is there, with "Advance paid".
5. **Live request:**
   1. Back as the customer, make a second booking and choose **Cash on delivery**.
   2. Within 5 seconds it appears on the agency's Requests page, marked **NEW**.
6. **Reject:** click **Reject** on the first booking without a reason. The button stays disabled. Type "No crew free that morning" and confirm.
7. **Accept:** click **Accept** on the second booking.
8. **Customer → My bookings:** the first booking shows "Declined: No crew free that morning" and "advance refunded". The second shows "Accepted by agency". The **Updates** list shows both notifications.
9. **Tests:** run `npm test` in `server/`. **45 tests pass.**
