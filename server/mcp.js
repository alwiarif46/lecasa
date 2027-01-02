// LeCasa MCP server: every part of the ERP as tools for Claude, with the owner's rights.
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as ops from "./ops.js";
import * as pay from "./payments.js";
import { GatewayError } from "./gateways.js";
import { entities as E } from "./store.js";
import { ENTITIES, describeText } from "./schema.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const month = z.string().regex(/^\d{4}-\d{2}$/).describe("YYYY-MM");
const ref = (what) => z.string().describe(`${what}: id or name`);
const money = z.number().nonnegative();
const entityName = z.enum(Object.keys(ENTITIES));
const MONEY_OUT = new Set(["Payee", "Payout", "PaymentLink"]);

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const RISKY = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

const out = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 1) }] });

function wrap(fn) {
  return async (args) => {
    try {
      return out(await fn(args || {}));
    } catch (err) {
      const msg = err instanceof ops.OpError || err instanceof GatewayError || err.status ? err.message : `Server error: ${err.message}`;
      return { isError: true, content: [{ type: "text", text: msg }] };
    }
  };
}

// Turn names into ids for imports: staff, site, party, contractor, product.
const LINKS = [
  ["staff", "Staff", "staff_id", "staff_name"],
  ["site", "Site", "site_id", "site_name"],
  ["party", "Party", "party_id", "party_name"],
  ["contractor", "Contractor", "contractor_id", "contractor_name"],
  ["product", "Product", "product_id", "product_name"],
];

async function importRecords({ entity, rows, dry_run = true }) {
  const spec = ENTITIES[entity];
  if (entity === "AppUser") throw new ops.OpError("Use save_login for logins, so PINs are hashed.");
  if (MONEY_OUT.has(entity)) throw new ops.OpError("Use save_payee, request_payout or create_payment_link.");
  const ready = [];
  const problems = [];
  for (const [i, raw] of rows.entries()) {
    const row = { ...raw };
    try {
      for (const [key, ent, idKey, nameKey] of LINKS) {
        if (row[key] != null && !row[idKey]) {
          const hit = await ops.resolve(ent, row[key], { label: ent.toLowerCase() });
          row[idKey] = hit.id;
          row[nameKey] ||= hit.name;
          delete row[key];
        }
      }
      const missing = spec.required.filter((k) => row[k] == null || row[k] === "");
      if (missing.length) throw new ops.OpError(`missing ${missing.join(", ")}`);
      ready.push(row);
    } catch (err) {
      problems.push({ row: i + 1, error: err.message });
    }
  }
  if (dry_run || problems.length) return { dry_run: true, would_create: ready.length, problems, preview: ready.slice(0, 5), next: problems.length ? "Fix the problem rows and call again." : "Call again with dry_run false to save." };
  const created = await E[entity].bulkCreate(ready.map((r) => ({ ...r, created_by_id: "mcp" })));
  return { created: created.length, ids: created.map((r) => r.id) };
}

export function buildServer() {
  const s = new McpServer({ name: "lecasa-erp", version: "1.0.0" }, {
    instructions:
      "LeCasa ERP for a UPVC doors and windows factory. Money is in rupees, dates YYYY-MM-DD, India time. Use names or ids for people, sites, parties and products; tools reply with choices when a name is ambiguous. Prefer the specific tools (create_invoice, create_proforma, create_credit_note, create_challan, record_party_payment, mark_attendance, add_expenses, hire_contractor) over import_records, because they apply tax, numbering, stock and pay rules. For backfill from paper or files: read the document, call the tool with dry_run where offered, show the user what will be saved, then save. Old invoices: pass invoice_number from the paper and affect_stock false. Payments: create_payment_link collects from clients; request_payout only prepares a payout, and the owner approves it in the app with a PIN. Never say money was sent until list_payouts shows processed.",
  });
  const tool = (name, title, description, input, annotations, fn) => s.registerTool(name, { title, description, inputSchema: input, annotations }, wrap(fn));

  /* Overview and data */
  tool("lecasa_overview", "Business overview", "Sales and dues this month, overdue invoices, low stock, sites needing attention, field check-ins today, contractor dues.", {}, READ, () => ops.overview());
  tool("describe_data", "Describe the data", "Every record type with its fields, and how many records each has. Read this before import_records or find_records.", {}, READ, async () => ({ entities: describeText(), counts: await ops.counts() }));
  tool("find_records", "Find records", "Search any record type. where: {field: value} or {field: {$gte, $lte, $in, $ne, $contains}}.", {
    entity: entityName, where: z.record(z.any()).optional(), sort: z.string().optional().describe("field, or -field for newest first"), limit: z.number().int().min(1).max(500).optional(),
  }, READ, async ({ entity, where = {}, sort = "-created_date", limit = 50 }) => {
    const rows = await E[entity].filter(where, { sort, limit });
    const shaped = entity === "AppUser" ? rows.map(({ pin_hash, pin_seed, ...u }) => u) : entity === "Payee" ? rows.map(pay.publicPayee) : rows.map((r) => (r.photos?.length ? { ...r, photos: `${r.photos.length} photo(s)` } : r));
    return { count: rows.length, rows: shaped };
  });
  tool("import_records", "Import records (backfill)", "Bulk add records of any type from paper registers, spreadsheets or old files. Names in staff/site/party/contractor/product are matched to ids. Runs as a dry run unless dry_run is false.", {
    entity: entityName, rows: z.array(z.record(z.any())).min(1).max(500), dry_run: z.boolean().optional(),
  }, WRITE, importRecords);
  tool("update_record", "Update a record", "Change fields on one record of any type. Prefer the specific tools where one exists.", { entity: entityName, id: z.string(), changes: z.record(z.any()) }, WRITE, async ({ entity, id, changes }) => {
    if (entity === "AppUser") throw new ops.OpError("Use save_login for logins.");
    if (MONEY_OUT.has(entity)) throw new ops.OpError("Payees, payouts and payment links change only through their own tools or the app.");
    if (entity === "Product" && "stock_qty" in changes) throw new ops.OpError("Use adjust_stock so the stock register stays correct.");
    if (entity === "Invoice" && Object.keys(changes).some((k) => !["notes", "due_date", "place_of_supply"].includes(k))) throw new ops.OpError("Invoices only allow notes, due_date and place_of_supply to change here. Cancel and recreate to change items or amounts; payments go through record_invoice_payment.");
    // An advance that was really a payment against the balance: same money, so the balance does not move.
    if (entity === "Advance" && Object.keys(changes).length === 1 && changes.source === "account") {
      const a = await E.Advance.get(id);
      return ops.moveAdvancesToAccount({ party: a.party_id, advances: [id] });
    }
    if (["CreditNote", "Advance"].includes(entity) && Object.keys(changes).some((k) => k !== "notes")) throw new ops.OpError(`${entity === "CreditNote" ? "Credit notes" : "Advances"} only allow notes to change here, because amounts feed the ledger. Use cancel_credit_note or cancel_advance, then make it again.`);
    if (entity === "Proforma" && Object.keys(changes).some((k) => !["notes", "valid_until", "status"].includes(k))) throw new ops.OpError("Change proforma items in the app, so totals and tax are worked out again.");
    if (["Payment", "StockMovement", "SiteCheckin"].includes(entity)) throw new ops.OpError(`${entity} records are a register and are not edited. ${entity === "Payment" ? "Use remove_invoice_payment and record it again." : ""}`.trim());
    if (entity === "Payroll" && ["basic", "net_pay", "allowances", "overtime_amount", "deductions", "advance"].some((k) => k in changes)) throw new ops.OpError("Use edit_payroll so net pay is worked out again.");
    if (entity === "Expense" && "category_name" in changes) throw new ops.OpError("Use update_expense to change the category.");
    return E[entity].update(id, changes);
  });
  tool("delete_record", "Delete a record", "Permanently delete one record. Invoices cannot be deleted, cancel them. Needs confirm true after the user agrees.", { entity: entityName, id: z.string(), confirm: z.boolean() }, RISKY, async ({ entity, id, confirm }) => {
    if (!confirm) throw new ops.OpError("Ask the user first, then call again with confirm true.");
    if (entity === "Invoice") throw new ops.OpError("Invoices are cancelled, not deleted. Use cancel_invoice.");
    if (entity === "Payment") throw new ops.OpError("Use remove_invoice_payment so the invoice balance is corrected.");
    if (entity === "StockMovement") throw new ops.OpError("Stock register lines are not deleted. Use adjust_stock to correct stock.");
    if (entity === "Party" && (await E.Invoice.filter({ party_id: id }, { limit: 1 })).length) throw new ops.OpError("This party has invoices. Mark it inactive with save_party (status inactive) so its ledger stays correct.");
    if (["CreditNote", "Advance", "Proforma", "DeliveryChallan"].includes(entity)) throw new ops.OpError("These are cancelled, not deleted, so numbering and the ledger stay correct. Use cancel_credit_note, cancel_advance, set_proforma_status or update_challan.");
    if (entity === "AppUser") throw new ops.OpError("Switch the login off with save_login (active false).");
    if (MONEY_OUT.has(entity)) throw new ops.OpError("Payees are switched off with save_payee (active false); payouts and links are cancelled, not deleted.");
    const r = await E[entity].get(id);
    await E[entity].delete(id);
    return { deleted: entity, id, name: r.name || r.title || r.invoice_number || "" };
  });

  /* Parties, products, stock */
  tool("save_party", "Add or edit a client", "Create a party (client), or update one by id.", {
    id: z.string().optional(), name: z.string().optional(), contact_person: z.string().optional(), phone: z.string().optional(), email: z.string().optional(), gstin: z.string().optional(),
    billing_address: z.string().optional(), city: z.string().optional(), state: z.string().optional(), pincode: z.string().optional(), credit_limit: money.optional(), opening_balance: z.number().optional(), status: z.enum(["active", "inactive"]).optional(), notes: z.string().optional(),
  }, WRITE, ops.upsertParty);
  tool("party_statement", "Client statement", "What a client was billed, paid and still owes: running ledger (invoices, payments, advances, credit notes, settlement discounts), overdue amount and unpaid money by age. from and to limit the ledger and carry the earlier balance forward.", { party: ref("Party"), from: date.optional(), to: date.optional() }, READ, ({ party, from, to }) => ops.partyStatement(party, { from, to }));
  tool("save_product", "Add or edit a product", "Create a stock item (stock_qty here becomes opening stock), or update one by id. Change stock with adjust_stock.", {
    id: z.string().optional(), name: z.string().optional(), sku: z.string().optional(), category: z.string().optional(), unit: z.string().optional(), hsn_code: z.string().optional(), gst_rate: z.number().optional(),
    purchase_price: money.optional(), selling_price: money.optional(), stock_qty: z.number().optional(), min_stock: z.number().optional(), location: z.string().optional(), status: z.enum(["active", "inactive"]).optional(),
  }, WRITE, ops.upsertProduct);
  tool("adjust_stock", "Stock in, out or count", "Record stock received (in), issued (out) or a physical count (adjustment sets the quantity).", {
    product: ref("Product"), type: z.enum(["in", "out", "adjustment"]), quantity: z.number(), reference: z.string().optional(), party_name: z.string().optional(), date: date.optional(), notes: z.string().optional(),
  }, WRITE, ops.adjustStock);
  tool("list_products", "List products and stock", "Products with stock, minimum and price. low_only for items at or below minimum.", { low_only: z.boolean().optional() }, READ, async ({ low_only }) => {
    const rows = await E.Product.filter({}, { sort: "name", limit: 2000 });
    return rows.filter((p) => !low_only || Number(p.stock_qty) <= Number(p.min_stock)).map((p) => ({ id: p.id, name: p.name, unit: p.unit, stock: p.stock_qty, min: p.min_stock, rate: p.selling_price, gst: p.gst_rate }));
  });

  /* Invoices */
  const item = z.object({
    product: z.string().optional().describe("product id or name; fills rate, unit, HSN and GST"), description: z.string().optional(), qty: z.number().positive(), rate: money.optional(),
    gst_rate: z.number().optional().describe("0, 5, 12, 18 or 28"), unit: z.string().optional(), hsn_code: z.string().optional(),
  });
  tool("create_invoice", "Create an invoice", "Make a GST invoice with next number, tax and stock out. For old paper invoices pass invoice_number and affect_stock false. paid_amount records money already received.", {
    party: ref("Party").optional(), invoice_date: date.optional(), due_date: date.optional(), items: z.array(item).min(1), discount: money.optional(), tax_mode: z.enum(["intra", "inter"]).optional(),
    place_of_supply: z.string().optional(), notes: z.string().optional(), invoice_number: z.string().optional(), affect_stock: z.boolean().optional(), paid_amount: money.optional(), payment_mode: z.string().optional(), payment_reference: z.string().optional(),
    order: z.string().optional().describe("order number or id; links the invoice to who gave the order and marks the order invoiced"),
    discount_pct: z.number().min(0).max(100).optional().describe("discount as a percent of the subtotal, instead of discount in rupees"),
    discount_reason: z.enum(["negotiation", "bulk", "regular", "festival", "referral", "delay", "defect", "rounding", "other"]).optional(), discount_by: z.string().optional().describe("who agreed the discount"),
    sent_via: z.enum(["whatsapp", "email", "hand", "courier"]).optional().describe("for backfill: the invoice was already sent this way"),
  }, WRITE, ops.createInvoice);
  /* Proformas, credit notes, delivery challans, party payments */
  tool("create_proforma", "Make a proforma invoice", "A priced quotation with GST (PI-YYYY-NNNN). No stock or ledger effect. valid_until defaults to 15 days. Turn it into a tax invoice with convert_proforma.", {
    party: ref("Party"), items: z.array(item).min(1), proforma_date: date.optional(), valid_until: date.optional(), discount: money.optional(), tax_mode: z.enum(["intra", "inter"]).optional(), notes: z.string().optional(),
  }, WRITE, ops.createProforma);
  tool("set_proforma_status", "Update a proforma", "Mark a proforma sent, accepted, back to draft, or cancelled, and optionally change valid_until. Converted or cancelled proformas can't change.", {
    proforma: z.string().describe("proforma number or id"), status: z.enum(["draft", "sent", "accepted", "cancelled"]), valid_until: date.optional(),
  }, WRITE, ops.setProformaStatus);
  tool("convert_proforma", "Turn a proforma into a tax invoice", "Makes the GST invoice from the proforma's items, discount and tax type (stock goes out as for any invoice) and marks the proforma converted.", {
    proforma: z.string().describe("proforma number or id"), invoice_date: date.optional(), due_date: date.optional(), notes: z.string().optional(),
  }, WRITE, ops.convertProforma);
  tool("create_credit_note", "Make a credit note", "GST credit note against an invoice (CN-YYYY-NNNN) for returns, damage, rate corrections, short supply or a discount after sale. Rates, GST and the invoice discount come from the invoice, and quantities can't exceed what is left after earlier credit notes. It lowers the invoice balance; on a paid invoice the credit becomes the party's advance. restock puts returned or damaged goods back into stock. Use dry_run first and show the user.", {
    invoice: z.string().describe("invoice number or id"),
    lines: z.array(z.object({ line: z.number().int().min(0).optional().describe("0-based line on the invoice"), product: z.string().optional(), description: z.string().optional().describe("part of the line description"), qty: z.number().positive() })).optional(),
    all_remaining: z.boolean().optional().describe("credit everything not yet credited"),
    reason: z.enum(["return", "damage", "rate", "short", "discount", "other"]).optional(), date: date.optional(), restock: z.boolean().optional(), notes: z.string().optional(), dry_run: z.boolean().optional(),
  }, WRITE, ops.createCreditNote);
  tool("cancel_credit_note", "Cancel a credit note", "Puts the invoice balance back and reverses any restock. Refused if the advance it created was already used. Ask the user first.", { credit_note: z.string().describe("credit note number or id") }, RISKY, ops.cancelCreditNote);
  tool("create_challan", "Make a delivery challan", "Delivery challan (DC-YYYY-NNNN) that goes with the goods. Give an invoice to copy its items, or list items. No stock or money effect.", {
    party: ref("Party").optional(), invoice: z.string().optional(), site: ref("Site").optional(),
    items: z.array(z.object({ description: z.string(), qty: z.number().positive(), unit: z.string().optional() })).optional(),
    challan_date: date.optional(), purpose: z.enum(["supply", "site", "approval", "job_work", "return", "other"]).optional(), delivery_address: z.string().optional(),
    vehicle_number: z.string().optional(), driver_name: z.string().optional(), driver_phone: z.string().optional(), notes: z.string().optional(),
  }, WRITE, ops.createChallan);
  tool("update_challan", "Mark a challan delivered, returned or cancelled", "delivered with received_by (name at site); returned for goods sent on approval that came back.", {
    challan: z.string().describe("challan number or id"), status: z.enum(["delivered", "returned", "cancelled"]), received_by: z.string().optional(), date: date.optional(),
  }, WRITE, ops.updateChallan);
  tool("record_party_payment", "Record a payment from a party", "Money received from a party, taken off its running balance (opening balance and invoices together). This is the normal way to record a client payment: it is not an advance and needs no invoice. Name invoices only when the money is for those bills; any extra stays on the account. Use dry_run to preview.", {
    party: ref("Party"), amount: z.number().positive(), date: date.optional(), mode: z.enum(["cash", "bank", "upi", "cheque"]).optional(), reference: z.string().optional(), notes: z.string().optional(),
    invoices: z.array(z.string()).optional().describe("invoice numbers this money is for; leave out to put it on the account"), dry_run: z.boolean().optional(),
  }, WRITE, ops.recordPartyPayment);
  tool("move_advances_to_account", "Turn advances into payments", "Advances that were really payments against the balance become payments on the party's account. The balance does not change. All open advances of the party, or only the ids given.", { party: ref("Party"), advances: z.array(z.string()).optional().describe("advance ids"), dry_run: z.boolean().optional() }, WRITE, ops.moveAdvancesToAccount);
  tool("cancel_advance", "Cancel an advance or account payment", "Cancel a wrongly entered advance or payment on account. Only if none of it was used on invoices. Get the id from list_sales_documents. Ask the user first.", { advance: z.string().describe("advance id") }, RISKY, ops.cancelAdvance);
  tool("cancel_invoice", "Cancel an invoice", "Cancel an invoice and return its stock. Ask the user first.", { invoice: z.string().describe("invoice number or id") }, RISKY, ({ invoice }) => ops.cancelInvoice(invoice));
  tool("record_invoice_payment", "Record a payment received", "Money received against an invoice. settle_rest_as_discount true closes the invoice when the client pays less, recording the rest as a discount (with reason and who agreed).", { invoice: z.string(), amount: z.number().positive(), date: date.optional(), mode: z.enum(["cash", "bank", "upi", "cheque"]).optional(), reference: z.string().optional(), notes: z.string().optional(), settle_rest_as_discount: z.boolean().optional(), discount_reason: z.enum(["settlement", "negotiation", "regular", "delay", "defect", "rounding", "other"]).optional(), discount_by: z.string().optional() }, WRITE, ops.recordPayment);
  tool("settle_with_discount", "Close an invoice with a discount", "Write off the whole remaining balance of an invoice as a discount, when the client will not pay it.", { invoice: z.string(), reason: z.enum(["settlement", "negotiation", "regular", "delay", "defect", "rounding", "other"]).optional(), given_by: z.string().optional(), note: z.string().optional(), date: date.optional() }, WRITE, ops.settleWithDiscount);
  tool("list_discounts", "Discounts given", "Every discount on invoices and at settlement between dates, total and % of billing, with breakdown by reason, given_by, party or month.", { from: date.optional(), to: date.optional(), group: z.enum(["reason", "given_by", "party", "month"]).optional(), party: z.string().optional(), kind: z.enum(["invoice", "settlement"]).optional() }, READ, ops.listDiscounts);
  tool("undo_settlement_discount", "Undo a settlement discount", "Reopen an invoice that was closed with a settlement discount. Get discount_id from list_discounts.", { discount_id: z.string() }, WRITE, ops.undoSettlementDiscount);
  tool("list_invoices", "List invoices", "Invoices with balances, who ordered, and whether each was sent to the client. status: unpaid, partial, paid, cancelled, or due. sent false lists invoices not yet sent.", { status: z.enum(["unpaid", "partial", "paid", "cancelled", "due"]).optional(), party: z.string().optional(), from: date.optional(), to: date.optional(), limit: z.number().int().max(500).optional(), sent: z.boolean().optional() }, READ, ops.listInvoices);
  tool("get_invoice", "Invoice detail", "One invoice with items, tax and payments.", { invoice: z.string() }, READ, ({ invoice }) => ops.getInvoice(invoice));

  /* People and pay */
  tool("save_staff", "Add or edit staff", "Create an employee (monthly_salary or daily_wage), or update one by id.", {
    id: z.string().optional(), name: z.string().optional(), role: z.string().optional(), department: z.string().optional(), phone: z.string().optional(), email: z.string().optional(), address: z.string().optional(), join_date: date.optional(),
    employment_type: z.enum(["full_time", "contract", "part_time"]).optional(), monthly_salary: money.optional(), daily_wage: money.optional(), status: z.enum(["active", "inactive"]).optional(), notes: z.string().optional(),
  }, WRITE, ops.upsertStaff);
  tool("list_staff", "List staff", "Employees with role, pay and status.", { include_inactive: z.boolean().optional() }, READ, async ({ include_inactive }) => (await E.Staff.filter({}, { sort: "name", limit: 2000 })).filter((s) => include_inactive || s.status !== "inactive").map((s) => ({ id: s.id, name: s.name, role: s.role, phone: s.phone, monthly_salary: s.monthly_salary, daily_wage: s.daily_wage, status: s.status })));
  tool("mark_attendance", "Mark attendance", "Mark one day for several staff. Use for today or to backfill a paper register day by day. everyone_else: present marks all other active staff present. overwrite false keeps days already marked.", {
    date: date, entries: z.array(z.object({ staff: ref("Staff"), status: z.enum(["present", "absent", "half_day", "leave"]), check_in: z.string().optional(), check_out: z.string().optional(), overtime_hours: z.number().optional(), notes: z.string().optional() })).min(1),
    overwrite: z.boolean().optional(),
    everyone_else: z.enum(["present", "absent", "half_day", "leave"]).optional().describe("mark every other active staff member with this status, e.g. present"),
  }, WRITE, ops.markAttendance);
  tool("attendance_report", "Attendance report", "Per person for a month: present, half days, leave, absent, payable days and pay so far.", { month: month.optional(), staff: z.string().optional() }, READ, ops.attendanceReport);
  tool("run_payroll", "Payroll", "Work out pay for a month from attendance less advances. generate true saves draft payroll records.", { month, generate: z.boolean().optional() }, WRITE, ops.payroll);
  tool("mark_payroll_paid", "Mark salary paid", "Mark one person's payroll for a month as paid.", { month, staff: ref("Staff"), paid_date: date.optional() }, WRITE, ops.markPayrollPaid);
  tool("add_staff_earning", "Add overtime, bonus or other earning", "Money a staff member has earned on top of salary. It raises what is due and is not marked as paid; record the payment later with pay_staff using the same type and month. Give amount, or hours and rate.", { staff: ref("Staff"), type: z.enum(["overtime", "bonus", "reimbursement", "other"]).optional(), amount: z.number().positive().optional(), hours: z.number().positive().optional(), rate: z.number().positive().optional(), date: date.optional(), month: month.optional(), notes: z.string().optional() }, WRITE, ops.addStaffEarning);
  tool("pay_staff", "Pay staff or give advance", "Record salary, advance, bonus, overtime, reimbursement or other money given to staff.", { staff: ref("Staff"), amount: z.number().positive(), type: z.enum(["salary", "advance", "bonus", "overtime", "reimbursement", "other"]).optional(), date: date.optional(), mode: z.string().optional(), month: month.optional(), reference: z.string().optional(), notes: z.string().optional() }, WRITE, ops.staffPayment);

  /* Expenses */
  tool("add_expenses", "Add expenses", "Add one or many expenses (from bills, vouchers, a cash book). New categories are created.", {
    rows: z.array(z.object({ date: date.optional(), description: z.string().optional(), category: z.string().optional(), amount: z.number().positive(), paid_to: z.string().optional(), mode: z.string().optional(), reference: z.string().optional(), notes: z.string().optional() })).min(1).max(500),
  }, WRITE, ops.addExpenses);
  tool("expense_summary", "Expense summary", "Expenses between two dates, by category.", { from: date, to: date }, READ, ops.expenseSummary);

  /* Sites */
  tool("list_sites", "List sites", "Sites with health, reasons, progress, team, contractors, open issues and pending counts.", { status: z.enum(["active", "on_hold", "completed", "all"]).optional() }, READ, ops.listSites);
  tool("site_detail", "Site detail", "Everything on one site: health, team, contractors with dues, open issues, pending, recent updates, today's check-ins.", { site: ref("Site") }, READ, ({ site }) => ops.siteDetail(site));
  tool("save_site", "Add or edit a site", "Create a site or update one by id. location takes '34.07, 74.82' or a Google Maps link and sets the check-in point.", {
    id: z.string().optional(), name: z.string().optional(), party: z.string().optional(), address: z.string().optional(), city: z.string().optional(), stage: z.string().optional(), status: z.string().optional(),
    start_date: date.optional(), target_date: date.optional(), value: money.optional(), progress: z.number().optional(), contact_name: z.string().optional(), contact_phone: z.string().optional(), hold_reason: z.string().optional(), notes: z.string().optional(),
    location: z.string().optional(), radius: z.number().optional(), start_time: z.string().optional().describe("HH:MM work start"),
  }, WRITE, ops.upsertSite);
  tool("assign_to_site", "Assign people to a site", "Deploy one or more staff to a site, each with a role (supervisor, fitter, technician, helper, driver).", { site: ref("Site"), people: z.array(z.object({ staff: ref("Staff"), role: z.string().optional() })).min(1), from_date: date.optional() }, WRITE, ops.assignPeople);
  tool("remove_from_site", "Remove from a site", "End a staff member's assignment at a site.", { site: ref("Site"), staff: ref("Staff") }, WRITE, ops.removeFromSite);
  tool("post_site_update", "Post a site update", "Progress report for a site: what happened, % done, stage. Backfill old diary entries with date.", { site: ref("Site"), note: z.string(), staff: z.string().optional().describe("who reported"), progress: z.number().min(0).max(100).optional(), stage: z.string().optional(), date: date.optional() }, WRITE, ops.postUpdate);
  tool("report_issue", "Report a site issue", "Record a problem at a site, who will fix it and by when. blocking means work is stopped.", { site: ref("Site"), title: z.string(), details: z.string().optional(), priority: z.enum(["low", "medium", "high", "critical"]).optional(), blocking: z.boolean().optional(), assign_to: z.string().optional(), due_date: date.optional(), reported_by: z.string().optional(), date: date.optional() }, WRITE, ops.reportIssue);
  tool("update_issue", "Update or close an issue", "Change an issue, reassign it, or close it with resolve true and a resolution.", { issue: z.string().describe("issue id or title"), site: z.string().optional(), resolve: z.boolean().optional(), resolution: z.string().optional(), resolved_by: z.string().optional(), priority: z.string().optional(), blocking: z.boolean().optional(), assign_to: z.string().optional(), due_date: date.optional(), details: z.string().optional() }, WRITE, ops.updateIssue);
  tool("list_issues", "List site issues", "Open issues (or all) across sites or for one site.", { site: z.string().optional(), open_only: z.boolean().optional() }, READ, ops.listIssues);
  tool("add_pending", "Add pending items", "Add things still pending at a site, with who must close each and by when.", { site: ref("Site"), items: z.array(z.object({ title: z.string(), type: z.string().optional(), owner: z.string().optional(), due_date: date.optional(), notes: z.string().optional() })).min(1) }, WRITE, ops.addPending);
  tool("close_pending", "Close a pending item", "Mark a pending item done (or not done).", { item: z.string().describe("id or title"), site: z.string().optional(), done: z.boolean().optional(), done_by: z.string().optional() }, WRITE, ops.closePending);
  tool("list_pending", "List pending items", "Open pending items across sites, for one site or one person, optionally overdue only.", { site: z.string().optional(), owner: z.string().optional(), overdue_only: z.boolean().optional() }, READ, ops.listPending);
  tool("needs_attention", "Needs attention", "Everything that needs the owner now: blocking issues, overdue items, silent sites, no team, people away or not checked in, idle contractors.", {}, READ, () => ops.attentionList());

  /* Field */
  tool("field_status", "Who is on site", "For a day: everyone deployed, whether they checked in, were away from the site, late, or missing.", { date: date.optional() }, READ, ops.fieldStatus);
  tool("person_history", "Person's check-ins and attendance", "One staff member or contractor's check-ins and attendance for a month.", { who: z.string(), month: month.optional() }, READ, ops.personHistory);
  tool("record_checkin", "Enter a check-in", "Enter a check-in or check-out for someone, for example from a paper register. Marked as entered by owner.", { who: z.string(), site: ref("Site"), kind: z.enum(["in", "out"]).optional(), date: date.optional(), time: z.string().describe("HH:MM"), lat: z.number().optional(), lng: z.number().optional() }, WRITE, ops.recordCheckin);

  /* Contractors */
  tool("save_contractor", "Add or edit a contractor", "Create an outside contractor or crew, or update one by id.", { id: z.string().optional(), name: z.string().optional(), firm: z.string().optional(), trade: z.string().optional(), phone: z.string().optional(), team_size: z.number().optional(), default_basis: z.enum(["day", "sqft", "fixed"]).optional(), default_rate: money.optional(), status: z.enum(["active", "inactive"]).optional(), notes: z.string().optional() }, WRITE, ops.upsertContractor);
  tool("hire_contractor", "Hire a contractor for a site", "Put a contractor on a site paid per day, per sqft, or a fixed amount.", { contractor: ref("Contractor"), site: ref("Site"), basis: z.enum(["day", "sqft", "fixed"]).optional(), rate: money.optional(), planned_qty: z.number().optional().describe("days or sqft planned"), scope: z.string().optional(), start_date: date.optional() }, WRITE, ops.hireContractor);
  tool("log_contractor_work", "Log contractor work", "Record work done: days for day wage, sqft for per-sqft, percent finished for fixed jobs.", { contractor: z.string().optional(), site: z.string().optional(), job: z.string().optional(), date: date.optional(), days: z.number().optional(), sqft: z.number().optional(), percent: z.number().optional(), workers: z.number().optional(), note: z.string().optional() }, WRITE, ops.logWork);
  tool("pay_contractor", "Pay a contractor", "Record a payment or advance to a contractor, optionally against a site job.", { contractor: ref("Contractor"), amount: z.number().positive(), site: z.string().optional(), job: z.string().optional(), type: z.enum(["payment", "advance"]).optional(), date: date.optional(), mode: z.string().optional(), reference: z.string().optional(), notes: z.string().optional() }, WRITE, ops.payContractor);
  tool("contractor_balances", "Contractor balances", "What each contractor earned, was paid and is due, with open jobs.", { contractor: z.string().optional() }, READ, ops.contractorBalances);

  /* Logins */
  tool("list_logins", "List logins", "Who can log in, their role and last login. PINs are never shown.", {}, READ, () => ops.listUsers());
  tool("save_login", "Create or change a login", "Create a login (mobile + 4-digit PIN), reset a PIN, change role, or switch it off (active false). id can be the login id or phone.", { id: z.string().optional(), name: z.string().optional(), phone: z.string().optional(), role: z.enum(["owner", "supervisor", "staff", "contractor"]).optional(), pin: z.string().regex(/^\d{4}$/).optional(), staff: z.string().optional(), contractor: z.string().optional(), active: z.boolean().optional() }, WRITE, ops.upsertLogin);

  /* Added after audit */
  tool("list_parties", "List clients", "Clients with invoice count, billed amount, balance and credit limit check.", { include_inactive: z.boolean().optional() }, READ, ops.listParties);
  tool("save_company", "Your company details", "Name, address, GSTIN, contact and terms of the company itself, printed on invoices and other documents. Only the fields given change. Bank details are entered by the owner in the app, under Company details.", { name: z.string().optional(), gstin: z.string().optional(), address: z.string().optional(), city: z.string().optional(), state: z.string().optional(), pincode: z.string().optional(), phone: z.string().optional(), email: z.string().optional(), website: z.string().optional(), terms: z.string().optional() }, WRITE, ops.saveCompany);
  tool("save_supplier", "Add or edit a supplier", "Create a supplier, or update one by id.", { id: z.string().optional(), name: z.string().optional(), contact_person: z.string().optional(), phone: z.string().optional(), email: z.string().optional(), gstin: z.string().optional(), city: z.string().optional(), state: z.string().optional(), materials_supplied: z.string().optional(), payment_terms: z.string().optional(), status: z.enum(["active", "inactive"]).optional(), notes: z.string().optional() }, WRITE, ops.upsertSupplier);
  tool("list_suppliers", "List suppliers", "Suppliers with what they supply and payment terms.", { include_inactive: z.boolean().optional() }, READ, ops.listSuppliers);
  tool("stock_movements", "Stock register", "Stock in, out and corrections, for one product or all, between dates.", { product: z.string().optional(), type: z.enum(["in", "out", "adjustment"]).optional(), from: date.optional(), to: date.optional(), limit: z.number().int().max(1000).optional() }, READ, ops.stockMovements);
  tool("save_eway_bill", "Add or edit an e-way bill", "Record an e-way bill and link it to an invoice. Validity is 1 day per 200 km. id is the bill id or number when editing.", { id: z.string().optional(), ewb_number: z.string().optional(), invoice: z.string().optional(), generated_date: date.optional(), vehicle_number: z.string().optional(), transporter_name: z.string().optional(), transporter_id: z.string().optional(), from_place: z.string().optional(), to_place: z.string().optional(), distance_km: z.number().optional(), goods_value: money.optional(), party_name: z.string().optional(), notes: z.string().optional() }, WRITE, ops.saveEwayBill);
  tool("cancel_eway_bill", "Cancel an e-way bill", "Cancel an e-way bill and unlink it from its invoice.", { eway_bill: z.string().describe("bill number or id") }, RISKY, ops.cancelEwayBill);
  tool("list_eway_bills", "List e-way bills", "E-way bills with validity; expired true when past valid_until.", { status: z.enum(["active", "cancelled"]).optional(), from: date.optional(), to: date.optional() }, READ, ops.listEwayBills);
  tool("sales_report", "Sales and GST report", "Invoices between dates grouped by month, day or party: taxable value, CGST, SGST, IGST, total, received, and value by GST rate. Use for GST returns and sales trends.", { from: date.optional(), to: date.optional(), group: z.enum(["month", "day", "party"]).optional() }, READ, ops.salesReport);
  tool("record_advance", "Record an advance from a party", "Money received from a party before there is an invoice for it. It reduces what they owe at once and can be used on invoices with use_advance.", { party: ref("Party"), amount: z.number().positive(), date: date.optional(), mode: z.enum(["cash", "bank", "upi", "cheque"]).optional(), reference: z.string().optional(), notes: z.string().optional() }, WRITE, ops.recordAdvance);
  tool("use_advance", "Use a party's advance on invoices", "Apply the party's unused advance to its unpaid invoices, oldest first on both sides. from_account true instead puts payments already on the party's account against the invoices named, marking them paid without new money. dry_run true shows the plan.", { party: ref("Party"), from_account: z.boolean().optional(), invoices: z.array(z.string()).optional().describe("only these invoice numbers"), dry_run: z.boolean().optional() }, WRITE, ops.useAdvance);
  tool("list_sales_documents", "Proformas, credit notes, challans, advances", "Proformas, credit notes, delivery challans and advances, for one party or all, optionally between dates.", { party: z.string().optional(), kind: z.enum(["proforma", "credit_note", "challan", "advance"]).optional(), from: date.optional(), to: date.optional() }, READ, ops.listSalesDocuments);
  tool("remove_invoice_payment", "Remove a payment", "Delete a wrong payment and correct the invoice balance. Get payment_id from get_invoice. Ask the user first.", { payment_id: z.string() }, RISKY, ops.removeInvoicePayment);
  tool("edit_payroll", "Edit a salary sheet", "Change allowances, overtime, deductions or advance on a draft payroll; net pay is worked out again.", { month, staff: ref("Staff"), allowances: money.optional(), overtime_amount: money.optional(), deductions: money.optional(), advance: money.optional(), notes: z.string().optional() }, WRITE, ops.editPayroll);
  tool("staff_ledger", "Staff ledger", "One person's month-by-month earned, paid and due, with recent payments.", { staff: ref("Staff") }, READ, ops.staffLedger);
  tool("update_expense", "Edit an expense", "Change an expense, including its category by name.", { id: z.string(), date: date.optional(), description: z.string().optional(), category: z.string().optional(), amount: z.number().positive().optional(), paid_to: z.string().optional(), mode: z.string().optional(), reference: z.string().optional(), notes: z.string().optional() }, WRITE, ops.updateExpense);
  tool("update_contractor_job", "Edit or finish a contractor job", "Change rate, planned quantity or scope, or set status done when the job is finished.", { job: z.string().optional(), contractor: z.string().optional(), site: z.string().optional(), rate: money.optional(), planned_qty: z.number().optional(), scope: z.string().optional(), status: z.enum(["active", "done"]).optional(), start_date: date.optional() }, WRITE, ops.updateContractorJob);
  tool("contractor_detail", "Contractor detail", "One contractor's jobs, work log and payments, with earned, paid and due.", { contractor: ref("Contractor") }, READ, ops.contractorDetail);
  tool("team_board", "Team board", "Which staff and contractors are at which active site, who is free, and sites with no one.", {}, READ, () => ops.teamBoard());
  tool("location_consents", "Location consents", "Who has agreed to location use at check-in, and when.", {}, READ, () => ops.consentList());

  /* Payments: links to collect from clients, payouts to staff, contractors and suppliers */
  const provider = z.enum(["razorpay", "payu"]).optional().describe("leave out to use whichever is set up");
  tool("payment_gateways", "Payment gateways", "Which of Razorpay and PayU are set up for payment links and payouts, test or live, and the daily payout limit.", {}, READ, () => pay.paymentsConfig());
  tool("create_payment_link", "Payment link for an invoice", "Create a Razorpay or PayU link for the balance due on an invoice. Share the url with the client; notify true also sends it by SMS and email. Payments are recorded on the invoice automatically.", { invoice: z.string(), provider, notify: z.boolean().optional() }, WRITE, pay.createPaymentLink);
  tool("check_payment_links", "Check payment links", "Ask the gateways whether open links were paid, and record any money received on the invoices.", { invoice: z.string().optional(), provider }, WRITE, pay.syncOpenLinks);
  tool("list_payment_links", "List payment links", "Payment links with status and amount received.", { status: z.enum(["created", "partially_paid", "paid", "expired", "cancelled"]).optional(), invoice: z.string().optional() }, READ, pay.listPaymentLinks);
  tool("cancel_payment_link", "Cancel a payment link", "Stop a link from being paid.", { id: z.string() }, RISKY, pay.cancelPaymentLink);
  tool("save_payee", "Add or edit a payee", "Bank account (account number + IFSC) or UPI ID that money is sent to, linked to a staff member, contractor or supplier. Account numbers are stored encrypted and never shown again.", {
    id: z.string().optional(), name: z.string().optional(), staff: z.string().optional(), contractor: z.string().optional(), supplier: z.string().optional(), method: z.enum(["bank", "upi"]).optional(),
    account_name: z.string().optional().describe("name on the bank account"), account_number: z.string().optional(), ifsc: z.string().optional(), vpa: z.string().optional().describe("UPI ID"), phone: z.string().optional(), email: z.string().optional(), active: z.boolean().optional(), notes: z.string().optional(),
  }, WRITE, pay.savePayee);
  tool("list_payees", "List payees", "Payees with method, last 4 digits or UPI ID, and who they are linked to.", { include_inactive: z.boolean().optional() }, READ, pay.listPayees);
  tool("request_payout", "Request a payout", "Prepare a bank or UPI payment to a payee (salary, advance, contractor, vendor, refund). It waits for the owner, who approves each payout in the app with their PIN. Claude cannot approve or send money.", {
    payee: z.string(), amount: z.number().positive(), purpose: z.enum(["salary", "advance", "contractor", "commission", "vendor", "refund", "other"]).optional(), commission: z.string().optional().describe("commission id when paying a commission by bank"), mode: z.enum(["IMPS", "NEFT", "RTGS", "UPI"]).optional(), provider, note: z.string().optional(), month: month.optional().describe("salary month"), job: z.string().optional().describe("contractor job id"),
  }, WRITE, (a) => pay.requestPayout({ ...a, requested_by: "Claude" }));
  tool("list_payouts", "List payouts", "Payouts with status: awaiting_approval, processing, processed (with bank UTR), failed, reversed, rejected.", { status: z.string().optional(), payee: z.string().optional() }, READ, pay.listPayouts);
  tool("check_payouts", "Check payouts", "Ask the gateways for the latest status of payouts in progress; successful ones are added to the staff, contractor or expense registers.", {}, WRITE, () => pay.syncOpenPayouts());
  tool("cancel_payout_request", "Cancel a payout request", "Cancel a payout that is still waiting for approval.", { id: z.string(), reason: z.string().optional() }, WRITE, pay.cancelPayoutRequest);

  /* Orders: who gave the order, and was the invoice sent */
  tool("save_order", "Add or edit an order", "Record an order: client, who gave it (name, phone), how it came in, who on our side took it, what was ordered, expected value, needed-by date, site, and commission if a contractor or agent brought it. Update by id or order number, including status (new, confirmed, in_production, ready, delivered, cancelled).", {
    id: z.string().optional(), party: z.string().optional(), ordered_by_name: z.string().optional(), ordered_by_phone: z.string().optional(),
    received_via: z.enum(["call", "whatsapp", "visit", "site", "email", "reference", "other"]).optional(), taken_by: z.string().optional().describe("staff member who took the order"),
    order_date: date.optional(), needed_by: date.optional(), description: z.string().optional(), estimated_value: money.optional(), site: z.string().optional(),
    status: z.enum(["new", "confirmed", "in_production", "ready", "delivered", "cancelled"]).optional(), notes: z.string().optional(),
    commission_to: z.string().optional().describe("contractor name or id (or any other person's name) who brought the order and gets commission"), commission_to_phone: z.string().optional(),
    commission_basis: z.enum(["pct_taxable", "pct_total", "fixed"]).optional().describe("percent of value before GST, percent of invoice total, or a fixed amount"), commission_rate: z.number().positive().optional().describe("percent, or rupees when fixed"),
    commission_due_on: z.enum(["payment", "invoice"]).optional().describe("payment: earned as the client pays (default); invoice: all due when the invoice is made"), no_commission: z.boolean().optional(),
    agreed_discount_type: z.enum(["amount", "pct"]).optional(), agreed_discount_value: z.number().min(0).optional().describe("discount promised to the client; fills into the invoice"), agreed_discount_reason: z.string().optional(),
  }, WRITE, ops.saveOrder);
  tool("list_commissions", "List commissions", "Commission owed to contractors or others who brought orders: full amount, earned so far, paid and due. due_only for what is payable now.", { referrer: z.string().optional(), due_only: z.boolean().optional() }, READ, ops.listCommissions);
  tool("pay_commission", "Pay a commission", "Record commission paid in cash, bank, UPI or cheque. Give the commission id, or the person and invoice. amount defaults to what is due now.", { commission: z.string().optional(), referrer: z.string().optional(), invoice: z.string().optional(), amount: z.number().positive().optional(), date: date.optional(), mode: z.enum(["cash", "bank", "upi", "cheque"]).optional(), reference: z.string().optional(), notes: z.string().optional() }, WRITE, ops.payCommission);
  tool("list_orders", "List orders", "Orders with who gave them and their invoice. view: open, to_invoice (delivered but no invoice), invoice_not_sent.", { view: z.enum(["open", "to_invoice", "invoice_not_sent"]).optional(), status: z.string().optional(), party: z.string().optional() }, READ, ops.listOrders);
  tool("mark_invoice_sent", "Mark invoice sent", "Record that an invoice was sent to the client by WhatsApp, email, hand or courier (date for old ones). undo true marks it not sent.", { invoice: z.string(), via: z.enum(["whatsapp", "email", "hand", "courier"]).optional(), to: z.string().optional().describe("phone or email it went to"), date: date.optional(), undo: z.boolean().optional() }, WRITE, ops.markInvoiceSent);

  return s;
}

export function keyOk(given) {
  const want = process.env.LECASA_MCP_KEY || "";
  if (want.length < 24 || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}
