# Going live: shared data, logins for everyone, and the Claude connector

The app runs in two modes:

- **Preview (local mode):** `npm run build:artifact`. Data stays in each browser. Used for the claude.ai preview.
- **Live (shared mode):** `npm run build` (what Vercel runs). Everyone logs in to one database, and Claude can work on the same data through the MCP connector.

## 1. Supabase (the database)

1. Create a new Supabase project (free plan is fine). Pick the Mumbai region.
2. Open **Connect** (top bar), choose **Transaction pooler**, and copy the connection string. It looks like
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`.
   Put your database password in place of `[YOUR-PASSWORD]`.
3. Nothing else. The app creates its table (`lecasa_records`) on first use. Row level security is on with no policies, so only the server can read it.

## 2. Vercel (hosting the app, the API and the MCP server)

1. Make the GitHub repo reachable by Vercel, then **Add New Project** and import `alwiarif46/lecasa`. Framework: Vite. Leave the build settings as they are (`vercel.json` sets them).
2. Under **Environment Variables** add:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase pooler string from step 1 |
   | `LECASA_SECRET` | any long random text, 32+ characters (signs logins) |
   | `LECASA_MCP_KEY` | another long random text, 32+ characters (the connector key) |

   Make random values with `openssl rand -hex 24`, or a password manager.
3. Deploy. Open the site. The first screen asks you to **set up the owner**: your name, mobile number and a PIN.
4. Add your team under **Users and logins**, then send them the site link. Each person logs in on their phone with their mobile number and PIN.

## 3. Claude connector (MCP)

1. In claude.ai open **Settings, Connectors, Add custom connector**.
2. Name: `LeCasa`. URL: `https://<your-vercel-domain>/mcp/<LECASA_MCP_KEY>`.
3. Save, then turn it on in a chat.

Anyone who has this URL has full owner access. Keep it private. To revoke it, change `LECASA_MCP_KEY` in Vercel and redeploy, then update the connector URL.

### What Claude can do with it (48 tools)

- **Overview:** sales and dues this month, overdue invoices, low stock, sites needing attention, who is on site.
- **Clients and billing:** add or edit parties, create GST invoices (numbering, CGST/SGST or IGST, stock out), record payments, cancel invoices (stock back), client statements.
- **Stock:** add products with opening stock, stock in, out and physical counts, low-stock list.
- **Staff:** add staff, mark attendance for a day, attendance report, payroll for a month, mark salary paid, advances.
- **Expenses:** add many at once, summary by category.
- **Sites:** add or edit sites (with a Google Maps link for the check-in point), assign people with roles, post updates, report and close issues, add and close pending items, needs-attention list.
- **Field:** who checked in where today, a person's month of check-ins, enter a check-in from a paper register.
- **Contractors:** add, hire for a site by day, sqft or fixed amount, log work, pay or advance, balances.
- **Logins:** create logins, reset PINs, switch logins off.
- **Any record:** describe the data, search any record type, update or delete one record, bulk import.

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
