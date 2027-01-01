# Going live: shared data, logins for everyone, and the Claude connector

The app runs in two modes:

- **Preview (local mode):** `npm run build:artifact`. Data stays in each browser. Used for the claude.ai preview.
- **Live (shared mode):** `npm run build` (what Cloudflare Pages runs). Everyone logs in to one database, and Claude can work on the same data through the MCP connector.

## 1. Supabase (the database)

1. Create a new Supabase project (free plan is fine). Pick the Mumbai region.
2. Open **Connect** (top bar), choose **Transaction pooler**, and copy the connection string. It looks like
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`.
   Put your database password in place of `[YOUR-PASSWORD]`.
3. Nothing else. The app creates its table (`lecasa_records`) on first use. Row level security is on with no policies, so only the server can read it.

## 2. Cloudflare Pages (the app, the API and the MCP server)

The site is static files in `dist`. The API (`/api/data`) and the MCP server (`/mcp/<key>`) are Pages Functions in `functions/`. `wrangler.toml` turns on `nodejs_compat`, which the database driver needs.

1. In the Cloudflare dashboard open **Workers & Pages, Create, Pages, Connect to Git**, and pick `alwiarif46/lecasa`. (If the project already exists, open it, then **Settings, Builds**.)
2. Build settings: Framework preset **None** (or Vite), build command `npm run build`, build output directory `dist`.
3. **Settings, Variables and Secrets**, for Production (and Preview if you use it). Add as **Secret** (encrypted):

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase pooler string from step 1 |
   | `LECASA_SECRET` | any long random text, 32+ characters (signs logins) |
   | `LECASA_MCP_KEY` | another long random text, 32+ characters (the connector key) |

   Also add a plain variable `NODE_VERSION` = `22` so the build uses Node 22.
   Make random values with `openssl rand -hex 24`, or a password manager.
4. Deploy (push to `main`, or **Retry deployment**). Open the site. The first screen asks you to **set up the owner**: your name, mobile number and a PIN.
5. Add your team under **Users and logins**, then send them the site link. Each person logs in on their phone with their mobile number and PIN.

Server dates follow India time (`LECASA_TZ`, default `Asia/Kolkata`).

## 3. Payments: Razorpay and PayU (optional)

Add only the keys for the gateways you use. Use test keys first, then swap in live keys.

**Money in (payment links on invoices)**

| Gateway | Secrets to add in Cloudflare |
|---|---|
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (Dashboard, Account and Settings, API Keys) |
| PayU | `PAYU_MERCHANT_ID`, `PAYU_CLIENT_ID`, `PAYU_CLIENT_SECRET` (Dashboard, Developers, API keys for Payment Links), plus plain variable `PAYU_ENV` = `live` when you go live (default is test) |

**Money out (payouts to staff, contractors, suppliers)**

| Gateway | Secrets to add in Cloudflare |
|---|---|
| RazorpayX | the same Razorpay keys, plus `RAZORPAYX_ACCOUNT_NUMBER` (RazorpayX dashboard: your RazorpayX Lite or current account number, not a beneficiary's) |
| PayU Payouts | `PAYU_PAYOUT_MERCHANT_ID`, `PAYU_PAYOUT_CLIENT_ID`, `PAYU_PAYOUT_CLIENT_SECRET` (PayU Payouts dashboard) |

Also set:

- `PAYOUT_DAILY_LIMIT`: the most that can be paid out in one day, in rupees (default 200000).
- `PAYEE_KEY`: a separate long random text used to encrypt bank account numbers. Set it once and never change it. If it changes, saved accounts must be entered again.

**Webhooks** (so payments update by themselves)

- Razorpay Dashboard, Webhooks: URL `https://<your-pages-domain>/webhooks/razorpay`, choose a secret and add it in Cloudflare as `RAZORPAY_WEBHOOK_SECRET`. Events: `payment_link.paid`, `payment_link.partially_paid`. For RazorpayX (in the RazorpayX dashboard, webhooks): `payout.processed`, `payout.failed`, `payout.reversed`, `payout.updated`.
- PayU Dashboard, Webhooks (payments): `https://<your-pages-domain>/webhooks/payu`. PayU Payouts webhooks: the same URL. PayU does not sign webhooks, so LeCasa treats them only as a nudge and confirms every payment and payout with PayU's own API before recording it.
- Without webhooks, use **Check payment** on the invoice or **Check status** on the Payments page.

**How payouts work**

1. Add a payee on **Payments** (bank account + IFSC, or UPI ID). Account numbers are stored encrypted; only the last 4 digits are ever shown.
2. Prepare a payout (you, or Claude through the connector). It waits under **Waiting for your approval**.
3. You tap **Approve and send** and enter your PIN. Only the owner can approve, one payout at a time, within the daily limit. Two taps at once still send once.
4. When the bank confirms, the payout shows **Paid** with the bank reference (UTR) and is added to the staff ledger, contractor payments, or expenses (category "Supplier payments" or "Payouts").

## 4. Claude connector (MCP)

1. In claude.ai open **Settings, Connectors, Add custom connector**.
2. Name: `LeCasa`. URL: `https://<your-pages-domain>/mcp/<LECASA_MCP_KEY>`.
3. Save, then turn it on in a chat.

Anyone who has this URL has full owner access. Keep it private. To revoke it, change `LECASA_MCP_KEY` in Cloudflare and redeploy, then update the connector URL.

### What Claude can do with it (95 tools)

- **Overview:** sales and dues this month, overdue invoices, low stock, sites needing attention, who is on site.
- **Orders:** record who gave an order, how it came in and who took it, move it through production to delivery, make the invoice from it, list orders not yet invoiced, and mark invoices sent to the client or list the ones not sent. Set commission on an order for the contractor or agent who brought it, list commission due, and pay it.
- **Discounts:** discount on an invoice in rupees or percent with a reason and who agreed it, close an invoice when the client pays less (settlement discount), undo it, and a discount report by reason, person, client or month.
- **Clients, suppliers and billing:** add or edit clients and suppliers, client list with balances and credit limits, GST invoices (numbering, CGST/SGST or IGST, stock out), record or remove payments, cancel invoices (stock back), client statements, e-way bills linked to invoices, sales and GST report by month, day or client.
- **Stock:** add products with opening stock, stock in, out and physical counts, low-stock list, stock register.
- **Staff:** add staff, mark attendance for a day (or everyone present but a few), attendance report, payroll for a month, edit a salary sheet, mark salary paid, advances and other payments, a person's month-by-month ledger.
- **Expenses:** add many at once, edit one, summary by category.
- **Sites:** add or edit sites (with a Google Maps link for the check-in point), assign people with roles, team board, post updates, report and close issues, add and close pending items, needs-attention list.
- **Field:** who checked in where today, a person's month of check-ins, enter a check-in from a paper register, who has agreed to location use.
- **Contractors:** add, hire for a site by day, sqft or fixed amount, change a job's rate or finish it, log work, pay or advance, balances, full detail per contractor.
- **Payments:** payment links for invoices (Razorpay or PayU), check whether they were paid, payees with bank or UPI details, payout requests to staff, contractors and suppliers, payout status. Claude can prepare a payout but cannot approve or send it.
- **Proformas, credit notes, challans:** make a proforma, mark it sent or accepted, turn it into a tax invoice; make a credit note against an invoice line by line (dry run first, quantities checked against earlier credit notes, restock for returns) or cancel one; make a delivery challan from an invoice or a list of goods and mark it delivered or returned.
- **Party payments:** one receipt split across a party's unpaid invoices oldest first (or the invoices named), with any extra kept as an advance; cancel a wrongly entered advance.
- **Advances and statements:** record an advance from a party before the invoice, use it on unpaid invoices (oldest first), full party statement with running ledger, overdue and unpaid money by age, and a list of proformas, credit notes, challans and advances. The sales report also shows credit notes and GST net of them.
- **Logins:** create logins, reset PINs, switch logins off.
- **Any record:** describe the data, search any record type, update or delete one record, bulk import. Edits that would break totals (invoice amounts, payments, stock, salary sheets) are refused and point to the right tool.

### Backfill from paper or old files

Attach photos of registers, bill books or vouchers, or Excel/PDF files, in a chat with the connector on, and say what they are. For example:

- "This is our attendance register for November. Mark it."
- "These are last year's invoices. Add them with their own numbers and don't touch stock."
- "Add these expense vouchers."

Claude reads the documents, shows you what it will save (bulk imports run as a dry run first), and saves after you agree. Old invoices keep their paper numbers (`invoice_number`) and use `affect_stock: false`.

## Testing locally

```
npm install
LECASA_SECRET=dev-secret-0123456789abcdef LECASA_MCP_KEY=dev-key-0123456789abcdefghijkl npm run dev:api   # backend on :8787 (embedded Postgres)
npm run dev:full                                                                                           # app on :5173 using that backend
node scripts/mcp-test.mjs http://localhost:8787/mcp/dev-key-0123456789abcdefghijkl                        # runs every MCP tool
```

Set `DATABASE_URL` before `npm run dev:api` to test against Supabase instead.

To run the site and functions in Cloudflare's own runtime: put `DATABASE_URL`, `LECASA_SECRET` and `LECASA_MCP_KEY` in a `.dev.vars` file (not committed), then `npm run build && npx wrangler pages dev dist`.

## Sales documents (in the app)

- **Proforma:** a priced quotation with GST. No effect on stock or the ledger. "Make tax invoice" turns it into an invoice with the same items.
- **Credit note:** made from an invoice, line by line, at the invoice's own rates. It lowers what the party owes and reverses the GST. For returns and damage it can put the goods back into stock. If the invoice was already paid, the credit becomes an advance for the next invoice. An invoice with an active credit note cannot be cancelled until the credit note is.
- **Delivery challan:** goes with the goods, with a signature space for the receiver. No effect on stock or money (the invoice does that).
- **Advance:** money received before an invoice. It reduces the balance straight away; use it on invoices from the party page.

