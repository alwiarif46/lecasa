// End-to-end check of the MCP server: node scripts/mcp-test.mjs http://localhost:8787/mcp/<key>
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = process.argv[2];
const client = new Client({ name: "lecasa-test", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const { tools } = await client.listTools();
console.log(`tools: ${tools.length}`);

let failures = 0;
async function t(name, args = {}, expectError = false) {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text || "";
  const ok = expectError ? r.isError : !r.isError;
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${expectError ? " (expected error)" : ""}: ${text.replace(/\s+/g, " ").slice(0, 230)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
await t("describe_data");
await t("save_staff", { name: "Bilal Ahmad", role: "Supervisor", phone: "7006055506", monthly_salary: 18000, join_date: "2025-04-01" });
await t("save_staff", { name: "Sanjay Kumar", role: "Fitter", monthly_salary: 16000 });
await t("save_staff", { name: "Faisal Mir", role: "Helper", daily_wage: 550 });
await t("save_staff", { name: "No Pay" }, true);
await t("save_party", { name: "Greenfield Builders", gstin: "01AAFCG5521K1Z2", city: "Srinagar", state: "Jammu and Kashmir" });
await t("save_party", { name: "greenfield builders" }, true);
await t("save_product", { name: "Casement Door 7x3 ft", unit: "pcs", hsn_code: "3925", gst_rate: 18, selling_price: 19500, stock_qty: 5, min_stock: 2 });
await t("save_product", { name: "Toughened Glass 5mm", unit: "sqft", gst_rate: 18, selling_price: 95, stock_qty: 140, min_stock: 200 });
const inv = await t("create_invoice", { party: "Greenfield", items: [{ product: "casement", qty: 2 }, { product: "Toughened Glass 5mm", qty: 40.5 }], discount: 500 });
await t("record_invoice_payment", { invoice: inv.invoice.number, amount: 10000, mode: "upi", reference: "UTR123" });
await t("create_invoice", { party: "Greenfield", invoice_number: "LC-118", invoice_date: "2025-10-02", affect_stock: false, items: [{ description: "Sliding window", qty: 3, rate: 10400, gst_rate: 18 }], paid_amount: 36816 });
await t("adjust_stock", { product: "glass", type: "in", quantity: 300, reference: "ClearView bill 44" });
await t("list_products", { low_only: true });
await t("list_invoices", { status: "due" });
await t("party_statement", { party: "Greenfield Builders" });
await t("save_site", { name: "Greenfield Towers, Block B", party: "Greenfield", city: "Srinagar", location: "https://www.google.com/maps/@34.0716,74.8236,17z", target_date: "2027-02-15", value: 1250000, stage: "fabrication" });
await t("assign_to_site", { site: "Greenfield Towers", people: [{ staff: "Bilal", role: "supervisor" }, { staff: "Sanjay", role: "fitter" }] });
await t("assign_to_site", { site: "Greenfield Towers", people: [{ staff: "Nobody" }] }, true);
await t("save_contractor", { name: "Rafiq Dar", trade: "Fitter", default_basis: "sqft", default_rate: 18 });
await t("hire_contractor", { contractor: "Rafiq", site: "Greenfield", planned_qty: 2400, scope: "Window fixing, floors 1 to 4" });
await t("log_contractor_work", { contractor: "Rafiq", sqft: 320.5, date: today, note: "Floor 1" });
await t("pay_contractor", { contractor: "Rafiq", amount: 3000, type: "advance" });
await t("contractor_balances");
await t("post_site_update", { site: "Greenfield", staff: "Bilal", note: "Frames fixed on floor 1", progress: 30 });
await t("report_issue", { site: "Greenfield", title: "Glass short by 3 panes", priority: "high", blocking: true, assign_to: "Sanjay", due_date: today });
await t("add_pending", { site: "Greenfield", items: [{ title: "Silicone sealing floor 1", owner: "Sanjay", due_date: "2026-12-20" }, { title: "Client sign-off on colour", type: "approval" }] });
await t("list_pending", { overdue_only: true });
await t("close_pending", { item: "Client sign-off" });
await t("list_issues");
await t("update_issue", { issue: "Glass short", resolve: true, resolution: "3 panes delivered" });
await t("mark_attendance", { date: today, entries: [{ staff: "Bilal", status: "present" }, { staff: "Sanjay", status: "half_day" }, { staff: "Faisal", status: "absent" }] });
await t("import_records", { entity: "Attendance", rows: [{ staff: "Faisal Mir", date: `${month}-01`, status: "present" }, { staff: "Ghost", date: `${month}-01`, status: "present" }] });
await t("import_records", { entity: "Attendance", rows: [{ staff: "Faisal Mir", date: `${month}-01`, status: "present" }] });
await t("import_records", { entity: "Attendance", rows: [{ staff: "Faisal Mir", date: `${month}-01`, status: "present" }], dry_run: false });
await t("attendance_report", { month });
await t("pay_staff", { staff: "Bilal", amount: 2000, type: "advance" });
await t("run_payroll", { month, generate: true });
await t("mark_payroll_paid", { month, staff: "Bilal" });
await t("add_expenses", { rows: [{ description: "Factory power bill", category: "Electricity", amount: 14250, mode: "bank" }, { description: "Tempo to site", category: "Transport", amount: 2200 }] });
await t("expense_summary", { from: `${month}-01`, to: today });
await t("record_checkin", { who: "Sanjay", site: "Greenfield", kind: "in", time: "09:10", lat: 34.0719, lng: 74.8239 });
await t("field_status");
await t("person_history", { who: "Sanjay" });
await t("needs_attention");
await t("list_sites");
await t("site_detail", { site: "Greenfield" });
await t("save_login", { name: "Owner", phone: "9000000001", role: "owner", pin: "4321" });
await t("save_login", { phone: "9000000003", role: "staff", staff: "Sanjay", pin: "1234" });
await t("save_login", { phone: "9000000002", role: "supervisor", staff: "Bilal", pin: "1234" });
await t("save_login", { phone: "9000000004", role: "contractor", contractor: "Rafiq", pin: "1234" });
await t("save_login", { id: "9000000001", role: "staff", staff: "Faisal" }, true);
await t("list_logins");
await t("find_records", { entity: "Invoice", where: { invoice_date: { $gte: "2025-01-01" } }, sort: "-invoice_date", limit: 5 });
await t("delete_record", { entity: "Invoice", id: "x", confirm: true }, true);
await t("delete_record", { entity: "Payment", id: "x", confirm: false }, true);
await t("cancel_invoice", { invoice: inv.invoice.number });
await t("lecasa_overview");
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
await client.close();
process.exit(failures ? 1 : 0);
