# LeCasa ERP

Operations app for a UPVC doors and windows factory: parties, suppliers, GST invoices, stock, e-way bills, expenses, staff, attendance, payroll and site management.

## Sites

- **Site status** (`#/sites`): every site with a health flag (on track, needs attention, blocked), an attention list of overdue items, open blockers, silent sites and unassigned sites.
- **Site page**: stage, daily updates with photos, issues (priority, blocking, who fixes it), pending items with owner and due date, team, and one timeline.
- **Team board** (`#/team`): who works at which site and how many open items each person owns.

- **Contractors** (`#/contractors`): outside crews hired per site, paid by the day (days × rate), per sqft (sqft × rate) or a fixed amount (earned as % finished). Each contractor has jobs, a work log, payments and a balance due. Contractors show on the site page, the team board and the site timeline.

- **Site check-in** (`#/checkin`, "My day"): staff and contractors pick their name once on their phone, agree to location use, and tap Check in / Check out. The GPS point and time are saved with the distance from the site. Staff check-ins also mark attendance.
- **Field tracking** (`#/tracking`): who is on site, away from site, not checked in or late, on a free OpenStreetMap map. Each site has a check-in point, an allowed distance and a work start time (Edit site). Location is taken only on tap, never in the background. GPS needs the app served over https (Cloudflare Pages); the claude.ai preview blocks location and map tiles.

- **Logins** (`#/users`, owner only): each person logs in with a 10-digit mobile number and a 4-digit PIN (stored as a SHA-256 hash; 5 wrong PINs lock the number for 5 minutes). Roles: owner (everything), supervisor (own sites, no money), field staff and contractor (My day, Report on site, My history). Sample logins use PIN 1234: owner 9000000001, supervisor 9000000002, staff 9000000003, contractor 9000000004.
- **Two modes:** the preview build (`npm run build:artifact`) keeps data in each browser. The live build (`npm run build`, deployed on Cloudflare Pages with Pages Functions) uses one shared Postgres database through `/api/data`, with logins and role rules checked on the server. See SETUP.md.
- **Orders** (`#/orders`): who gave each order (name, phone), how it came in, who on our side took it, what was ordered, expected value and status. Make the invoice from the order. Invoices record whether they were sent to the client (WhatsApp, email, by hand, courier); unsent invoices and delivered-but-not-invoiced orders show on the dashboard. An order can carry commission for the contractor or agent who brought it (% before GST, % of total, or fixed; payable when invoiced or as the client pays); amounts follow the invoice, and commission is paid in cash or by bank payout.
- **Discounts** (`#/discounts`): a discount on an invoice is entered in rupees or percent with a reason and who agreed it (an order can carry an agreed discount that fills into the invoice). When a client pays less, the rest can be closed as a settlement discount, and undone. The page shows the month's total and share of billing, by reason, by who agreed, and by client.
- **Payments** (`#/payments`, owner only, live site): Razorpay and PayU payment links on invoices (recorded automatically by webhook or check), payees with encrypted bank or UPI details, and payouts by RazorpayX or PayU Payouts. Every payout needs the owner's PIN. See SETUP.md.
- **Claude connector:** `/mcp/<key>` is an MCP server with 83 tools covering clients, orders, suppliers, billing, e-way bills, GST reports, stock, staff, payroll, expenses, sites, field check-ins, contractors, payments, logins and bulk backfill. See SETUP.md.

Pay rules for contractors live in `src/lib/contractors.js`. Health rules live in `src/lib/sites.js`. A site needs attention when an item is overdue, a high issue is open, the target date has passed, no update came in for 2 days, or no one is assigned.

## Run

```
npm install
npm run dev
```

Build for hosting with `npm run build`; the static site is in `dist/`.

## Data

`src/api/base44Client.js` stores records in the browser's localStorage, with sample data from `src/api/seed.js`. Each browser keeps its own copy. Swap this file for a shared backend before more than one person uses the app.

## Pay rules

`src/lib/payroll.js` sets `PAID_SUNDAYS` and `PAID_LEAVE` (both on, monthly staff only). Pay is paid days ÷ days in month × monthly salary, or paid days × daily wage.
