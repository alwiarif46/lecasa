// Sample records so the app opens populated. All names and numbers are made up.
import { todayISO } from "@/lib/format";
import { computeTotals, lineAmount } from "@/lib/invoice";

const pad = (n) => String(n).padStart(2, "0");
let n = 0;
const rec = (data, date) => {
  n += 1;
  const stamp = `${date || todayISO()}T09:${pad(n % 60)}:00.000Z`;
  return { id: `seed${n}`, created_date: stamp, updated_date: stamp, created_by_id: "local-owner", ...data };
};

function monthKey(offset) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function seedData() {
  n = 0;
  const today = todayISO();
  const thisMonth = monthKey(0);
  const lastMonth = monthKey(-1);

  const parties = [
    rec({ name: "Shreeji Interiors", contact_person: "Mehul Shah", phone: "98250 55501", gstin: "24ABCDE1234F1Z5", billing_address: "12 Ring Road", city: "Surat", state: "Gujarat", pincode: "395002", credit_limit: 300000, opening_balance: 0, status: "active" }),
    rec({ name: "Greenfield Builders", contact_person: "Asif Lone", phone: "94190 55502", gstin: "01AAFCG5521K1Z2", billing_address: "Rajbagh", city: "Srinagar", state: "Jammu and Kashmir", pincode: "190008", credit_limit: 500000, opening_balance: 0, status: "active" }),
    rec({ name: "Kapoor Residence", contact_person: "Ritu Kapoor", phone: "98110 55503", billing_address: "Sector 50", city: "Noida", state: "Uttar Pradesh", pincode: "201301", status: "active" }),
  ];
  const suppliers = [
    rec({ name: "Veka Profiles Pvt Ltd", contact_person: "Sales desk", phone: "22400 55504", gstin: "27AACCV1234L1Z9", city: "Mumbai", state: "Maharashtra", materials_supplied: "UPVC profiles, steel reinforcement", payment_terms: "Net 30", status: "active" }),
    rec({ name: "ClearView Glass", contact_person: "Imran Bhat", phone: "94191 55505", city: "Jammu", state: "Jammu and Kashmir", materials_supplied: "Toughened and DGU glass", payment_terms: "Net 15", status: "active" }),
  ];
  const products = [
    rec({ name: "UPVC Profile 60mm White", sku: "PRF-60W", category: "UPVC Profile", unit: "mtr", hsn_code: "3916", gst_rate: 18, purchase_price: 210, selling_price: 290, stock_qty: 820, min_stock: 300, location: "Rack A1", status: "active" }),
    rec({ name: "Toughened Glass 5mm", sku: "GLS-5T", category: "Glass", unit: "sqft", hsn_code: "7007", gst_rate: 18, purchase_price: 68, selling_price: 95, stock_qty: 140, min_stock: 200, location: "Bay 2", status: "active" }),
    rec({ name: "Multipoint Lock Set", sku: "HW-MPL", category: "Hardware", unit: "set", hsn_code: "8301", gst_rate: 18, purchase_price: 1150, selling_price: 1650, stock_qty: 34, min_stock: 20, location: "Rack C3", status: "active" }),
    rec({ name: "Sliding Window 4x5 ft", sku: "FW-SL45", category: "Finished Window", unit: "pcs", hsn_code: "3925", gst_rate: 18, purchase_price: 7200, selling_price: 10400, stock_qty: 12, min_stock: 4, location: "Dispatch", status: "active" }),
    rec({ name: "Casement Door 7x3 ft", sku: "FD-CS73", category: "Finished Door", unit: "pcs", hsn_code: "3925", gst_rate: 18, purchase_price: 13800, selling_price: 19500, stock_qty: 5, min_stock: 2, location: "Dispatch", status: "active" }),
  ];

  const mkInvoice = (number, party, date, lines, paid) => {
    const items = lines.map(([p, qty]) => ({
      product_id: p.id, description: p.name, hsn_code: p.hsn_code, qty, unit: p.unit, rate: p.selling_price, gst_rate: p.gst_rate,
    }));
    const t = computeTotals(items, 0, "intra");
    return rec({
      invoice_number: number, party_id: party.id, party_name: party.name, party_gstin: party.gstin || "",
      party_address: [party.billing_address, party.city, party.state, party.pincode].filter(Boolean).join(", "),
      invoice_date: date, due_date: date, place_of_supply: party.state, tax_mode: "intra",
      items: items.map((i) => ({ ...i, amount: lineAmount(i) })),
      subtotal: t.subtotal, discount: 0, taxable_value: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: 0, total: t.total,
      paid_amount: paid === "full" ? t.total : paid, status: paid === "full" ? "paid" : paid > 0 ? "partial" : "unpaid",
    }, date);
  };
  const year = today.slice(0, 4);
  const invoices = [
    mkInvoice(`INV-${year}-0001`, parties[0], `${lastMonth}-08`, [[products[3], 6], [products[2], 6]], "full"),
    mkInvoice(`INV-${year}-0002`, parties[1], `${lastMonth}-21`, [[products[4], 3], [products[1], 40]], 30000),
    mkInvoice(`INV-${year}-0003`, parties[2], `${thisMonth}-04`, [[products[3], 2]], 0),
    mkInvoice(`INV-${year}-0004`, parties[1], `${thisMonth}-12`, [[products[0], 120], [products[2], 4]], "full"),
  ];
  const payments = invoices
    .filter((i) => i.paid_amount > 0)
    .map((i) => rec({ invoice_id: i.id, invoice_number: i.invoice_number, party_name: i.party_name, amount: i.paid_amount, date: i.invoice_date, mode: "bank", reference: "UTR sample" }, i.invoice_date));

  const staff = [
    rec({ name: "Bilal Ahmad", role: "Fabricator", department: "Production", phone: "70060 55506", join_date: "2025-04-01", employment_type: "full_time", monthly_salary: 18000, daily_wage: 0, status: "active" }),
    rec({ name: "Sanjay Kumar", role: "Fitter", department: "Installation", phone: "70060 55507", join_date: "2025-09-15", employment_type: "full_time", monthly_salary: 16000, daily_wage: 0, status: "active" }),
    rec({ name: "Faisal Mir", role: "Helper", department: "Production", phone: "70060 55508", join_date: "2026-02-01", employment_type: "contract", monthly_salary: 0, daily_wage: 550, status: "active" }),
  ];

  const attendance = [];
  const pattern = { 0: { 9: "leave", 17: "half_day" }, 1: { 5: "absent" }, 2: { 11: "absent", 12: "absent" } };
  for (const month of [lastMonth, thisMonth]) {
    const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    for (let d = 1; d <= days; d += 1) {
      const date = `${month}-${pad(d)}`;
      if (date >= today) break;
      if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) continue;
      staff.forEach((s, i) => {
        attendance.push(rec({ staff_id: s.id, staff_name: s.name, date, status: pattern[i][d] || "present", overtime_hours: 0 }, date));
      });
    }
  }

  const payroll = staff.map((s) => {
    const basic = s.monthly_salary || s.daily_wage * 24;
    return rec({ staff_id: s.id, staff_name: s.name, month: lastMonth, days_present: 25, days_payable: 30, basic, allowances: 0, overtime_amount: 0, deductions: 0, advance: 0, net_pay: basic, status: "paid", paid_date: `${thisMonth}-05` }, `${thisMonth}-05`);
  });
  const staffPayments = [
    rec({ staff_id: staff[0].id, staff_name: staff[0].name, amount: 3000, date: `${thisMonth}-10`, type: "advance", mode: "cash", month: thisMonth, reference: "Voucher 18" }, `${thisMonth}-10`),
  ];

  const categories = ["Electricity", "Machine maintenance", "Transport", "Tea and canteen"].map((name) => rec({ name, status: "active" }));
  const expenseRows = [
    ["Electricity", "Factory power bill", 14250, "JKPDD", "bank", 3],
    ["Machine maintenance", "Welding machine service", 4800, "Ali Engineering", "upi", 6],
    ["Transport", "Delivery to Rajbagh site", 2200, "Local tempo", "cash", 12],
    ["Tea and canteen", "Staff tea, first half", 1650, "Canteen", "cash", 15],
    ["Machine maintenance", "Cutting blades", 2600, "Tool House", "upi", 18],
    ["Transport", "Glass pickup from Jammu", 6500, "Highway carriers", "bank", 20],
  ];
  const expenses = expenseRows
    .map(([cat, description, amount, paid_to, mode, day]) => {
      const date = `${thisMonth}-${pad(day)}`;
      if (date > today) return null;
      const c = categories.find((x) => x.name === cat);
      return rec({ date, description, category_id: c.id, category_name: c.name, amount, paid_to, mode }, date);
    })
    .filter(Boolean);

  const base = {
    Party: parties, Supplier: suppliers, Product: products, Invoice: invoices, Payment: payments,
    StockMovement: [], EWayBill: [], Staff: staff, Attendance: attendance, Payroll: payroll,
    StaffPayment: staffPayments, ExpenseCategory: categories, Expense: expenses,
  };
  const withSites = { ...base, ...seedSites(base) };
  const withCons = { ...withSites, ...seedContractors(withSites) };
  const withChk = { ...withCons, ...seedCheckins(withCons) };
  const withUsers = { ...withChk, ...seedUsers(withChk) };
  const withOrders = { ...withUsers, ...seedOrders(withUsers) };
  const withComm = { ...withOrders, ...seedCommissions(withOrders) };
  return { ...withComm, ...seedDiscounts(withComm) };
}

// Sample sites, built from whatever parties and staff exist.
export function seedSites(data) {
  let k = 0;
  const today = todayISO();
  const shift = (days) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const r = (row, date = today) => {
    k += 1;
    const stamp = `${date}T10:${pad(k % 60)}:00.000Z`;
    return { id: `site-seed${k}`, created_date: stamp, updated_date: stamp, created_by_id: "local-owner", ...row };
  };
  const parties = data.Party || [];
  const staff = data.Staff || [];
  const p = (i) => parties[i] || {};
  const s = (i) => staff[i] || {};

  const pt = (i) => SEED_SITE_POINTS[i];
  const sites = [
    r({ ...pt(0), name: "Greenfield Towers, Block B", party_id: p(1).id, party_name: p(1).name || "Greenfield Builders", address: "Rajbagh", city: "Srinagar", site_type: "new_install", stage: "installation", progress: 62, status: "active", start_date: shift(-20), target_date: shift(6), value: 640000, notes: "42 windows, 12 doors across 6 floors." }),
    r({ ...pt(1), name: "Kapoor Residence", party_id: p(2).id, party_name: p(2).name || "Kapoor Residence", address: "Sector 50", city: "Noida", site_type: "replacement", stage: "measurement", progress: 10, status: "active", start_date: shift(-5), target_date: shift(25), value: 185000, notes: "Replace old aluminium sliders." }),
    r({ ...pt(2), name: "Shreeji showroom", party_id: p(0).id, party_name: p(0).name || "Shreeji Interiors", address: "Ring Road", city: "Surat", site_type: "new_install", stage: "fabrication", progress: 40, status: "active", start_date: shift(-12), target_date: shift(-1), value: 260000 }),
  ];
  const [a, b, c] = sites;
  const assign = (site, st, role) => st.id && r({ site_id: site.id, site_name: site.name, staff_id: st.id, staff_name: st.name, role, from_date: site.start_date, active: true });
  const team = [assign(a, s(0), "supervisor"), assign(a, s(2), "helper"), assign(b, s(1), "fitter"), assign(c, s(0), "supervisor")].filter(Boolean);

  const updates = [
    r({ site_id: a.id, date: shift(-3), staff_id: s(0).id, staff_name: s(0).name, progress: 55, note: "Floors 1 to 3 frames fixed. Glass for floor 4 not yet delivered.", photos: [] }, shift(-3)),
    r({ site_id: a.id, date: shift(-1), staff_id: s(0).id, staff_name: s(0).name, progress: 62, note: "Floor 4 frames up. Silicone work pending on floor 2.", photos: [] }, shift(-1)),
    r({ site_id: b.id, date: shift(-4), staff_id: s(1).id, staff_name: s(1).name, progress: 10, note: "Measurement done for living room and two bedrooms. Kitchen locked, owner away.", photos: [] }, shift(-4)),
  ];
  const issues = [
    r({ site_id: a.id, title: "Glass for floor 4 short by 18 sqft", details: "Supplier sent 5mm instead of 6mm for 3 panes.", priority: "high", blocking: false, status: "open", assigned_staff_id: s(0).id, assigned_staff_name: s(0).name, reported_by: s(0).name, reported_date: shift(-3), photos: [] }, shift(-3)),
    r({ site_id: c.id, title: "Profile colour mismatch on 2 frames", priority: "critical", blocking: true, status: "open", assigned_staff_id: s(0).id, assigned_staff_name: s(0).name, reported_by: s(0).name, reported_date: shift(-2), photos: [] }, shift(-2)),
  ];
  const pending = [
    r({ site_id: a.id, title: "Silicone sealing, floor 2", type: "work", owner_staff_id: s(2).id, owner_staff_name: s(2).name, due_date: shift(-1), done: false }),
    r({ site_id: a.id, title: "6mm glass, 3 panes from ClearView", type: "material", owner_staff_id: s(0).id, owner_staff_name: s(0).name, due_date: shift(2), done: false }),
    r({ site_id: b.id, title: "Kitchen window measurement", type: "measurement", owner_staff_id: s(1).id, owner_staff_name: s(1).name, due_date: shift(1), done: false }),
    r({ site_id: b.id, title: "Advance payment 30%", type: "payment", due_date: shift(-2), done: false }),
    r({ site_id: c.id, title: "Client sign-off on frame colour", type: "approval", due_date: shift(0), done: false }),
  ];
  return { Site: sites, SiteAssignment: team, SiteUpdate: updates, SiteIssue: issues, SitePending: pending };
}

// Sample outside contractors with one job of each pay type.
export function seedContractors(data) {
  let k = 0;
  const today = todayISO();
  const shift = (days) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const r = (row, date = today) => {
    k += 1;
    const stamp = `${date}T11:${pad(k % 60)}:00.000Z`;
    return { id: `con-seed${k}`, created_date: stamp, updated_date: stamp, created_by_id: "local-owner", ...row };
  };
  const sites = data.Site || [];
  const site = (i) => sites[i] || {};
  const contractors = [
    r({ name: "Rafiq Dar", firm: "Dar Fitting Crew", trade: "Fitter", phone: "70060 55511", team_size: 3, default_basis: "sqft", default_rate: 18, status: "active" }),
    r({ name: "Mohan Lal", trade: "Sealant / silicone", phone: "70060 55512", team_size: 1, default_basis: "day", default_rate: 900, status: "active" }),
    r({ name: "Gulzar Transport", trade: "Transport", phone: "70060 55513", default_basis: "fixed", default_rate: 6000, status: "active" }),
  ];
  const [rafiq, mohan, gulzar] = contractors;
  const job = (c, s, basis, rate, planned_qty, scope, start) =>
    s.id && r({ contractor_id: c.id, contractor_name: c.name, site_id: s.id, site_name: s.name, basis, rate, planned_qty, scope, start_date: start, status: "active" }, start);
  const jobs = [
    job(rafiq, site(0), "sqft", 18, 2400, "Fix frames and glass, floors 3 to 6", shift(-10)),
    job(mohan, site(0), "day", 900, 6, "Silicone sealing all floors", shift(-4)),
    job(gulzar, site(2), "fixed", 6000, 0, "Deliver frames Surat showroom, 2 trips", shift(-6)),
  ].filter(Boolean);
  const [j1, j2, j3] = jobs;
  const log = (j, date, q, note) =>
    j && r({ job_id: j.id, contractor_id: j.contractor_id, contractor_name: j.contractor_name, site_id: j.site_id, site_name: j.site_name, date, days: j.basis === "day" ? q : 0, sqft: j.basis === "sqft" ? q : 0, percent: j.basis === "fixed" ? q : 0, amount: Math.round(j.basis === "fixed" ? (j.rate * q) / 100 : q * j.rate), workers: 0, note }, date);
  const logs = [
    log(j1, shift(-8), 320, "Floor 3 east side"),
    log(j1, shift(-5), 410, "Floor 3 west, floor 4 east"),
    log(j1, shift(-2), 280, "Floor 4 west"),
    log(j2, shift(-3), 1, "Floor 1"),
    log(j2, shift(-2), 1, "Floor 2"),
    log(j2, shift(-1), 0.5, "Floor 3, half day rain"),
    log(j3, shift(-5), 50, "Trip 1 delivered"),
  ].filter(Boolean);
  const pay = (c, j, amount, date, type) => r({ contractor_id: c.id, contractor_name: c.name, job_id: j?.id || "", site_id: j?.site_id || "", site_name: j?.site_name || "", amount, date, mode: "cash", type }, date);
  const payments = [pay(rafiq, j1, 10000, shift(-6), "advance"), pay(gulzar, j3, 3000, shift(-5), "payment")];
  return { Contractor: contractors, ContractorJob: jobs, ContractorLog: logs, ContractorPayment: payments };
}

// Site GPS points and today's sample check-ins.
export const SEED_SITE_POINTS = [
  { lat: 34.0716, lng: 74.8236, radius: 200, start_time: "09:30" }, // Rajbagh, Srinagar
  { lat: 28.5703, lng: 77.3622, radius: 150, start_time: "10:00" }, // Sector 50, Noida
  { lat: 21.1959, lng: 72.8302, radius: 200, start_time: "09:30" }, // Ring Road, Surat
];

export function seedCheckins(data) {
  let k = 0;
  const today = todayISO();
  const sites = (data.Site || []).filter((s) => String(s.id).startsWith("site-seed"));
  const staff = data.Staff || [];
  const cons = data.Contractor || [];
  const at = (hhmm) => new Date(`${today}T${hhmm}:00`).toISOString();
  const row = (person, type, site, kind, hhmm, dLat, dLng, within, distance) => {
    k += 1;
    return {
      id: `chk-seed${k}`, created_date: at(hhmm), updated_date: at(hhmm), created_by_id: "local-owner",
      person_id: person.id, person_name: person.name, person_type: type, site_id: site.id, site_name: site.name,
      kind, date: today, time: hhmm, at: at(hhmm), lat: site.lat + dLat, lng: site.lng + dLng, accuracy: 12, distance_m: distance, within,
    };
  };
  const [a] = sites;
  const rows = [];
  if (a && staff[0]) rows.push(row(staff[0], "staff", a, "in", "09:12", 0.0004, 0.0003, true, 52));
  if (a && staff[2]) rows.push(row(staff[2], "staff", a, "in", "09:48", -0.0006, 0.0002, true, 69));
  if (a && cons[0]) rows.push(row(cons[0], "contractor", a, "in", "09:20", 0.019, 0.003, false, 2131));
  return { SiteCheckin: rows };
}

// Sample logins (PIN 1234). pin_seed is swapped for a hash on first login.
export function seedUsers(data) {
  const now = new Date().toISOString();
  const staff = data.Staff || [];
  const cons = data.Contractor || [];
  const byName = (list, n) => list.find((x) => x.name === n);
  const bilal = byName(staff, "Bilal Ahmad");
  const sanjay = byName(staff, "Sanjay Kumar");
  const rafiq = byName(cons, "Rafiq Dar");
  let k = 0;
  const u = (f) => {
    k += 1;
    return { id: `usr-seed${k}`, created_date: now, updated_date: now, created_by_id: "local-owner", active: true, pin_hash: "", pin_seed: "1234", ...f };
  };
  const rows = [u({ name: "Owner", phone: "9000000001", role: "owner" })];
  if (bilal) rows.push(u({ name: bilal.name, phone: "9000000002", role: "supervisor", staff_id: bilal.id }));
  if (sanjay) rows.push(u({ name: sanjay.name, phone: "9000000003", role: "staff", staff_id: sanjay.id }));
  if (rafiq) rows.push(u({ name: rafiq.name, phone: "9000000004", role: "contractor", contractor_id: rafiq.id }));
  return { AppUser: rows };
}

// Sample orders: who gave them, and invoices already sent or not.
export function seedOrders(data) {
  const now = new Date().toISOString();
  const today = todayISO();
  const parties = data.Party || [];
  const inv = data.Invoice || [];
  const staff = data.Staff || [];
  const by = (n) => parties.find((p) => p.name === n);
  let k = 0;
  const o = (f) => {
    k += 1;
    return { id: `ord-seed${k}`, created_date: now, updated_date: now, created_by_id: "local-owner", order_number: `ORD-${today.slice(0, 4)}-${String(k).padStart(4, "0")}`, ...f };
  };
  const g = by("Greenfield Builders");
  const kp = by("Kapoor Residence");
  const sh = by("Shreeji Interiors");
  const rows = [];
  const add = (p, f) => p && rows.push(o({ party_id: p.id, party_name: p.name, ...f }));
  const invFor = (pid) => inv.filter((i) => i.party_id === pid);
  const gi = g ? invFor(g.id) : [];
  add(g, { ordered_by_name: "Asif Lone", ordered_by_phone: "94190 55502", received_via: "visit", received_by_staff_id: staff[0]?.id || "", received_by_name: staff[0]?.name || "", order_date: gi[0]?.invoice_date || today, description: "Casement doors and 40 sqft toughened glass for Block A", estimated_value: 70000, status: "invoiced", invoice_id: gi[0]?.id || "", invoice_number: gi[0]?.invoice_number || "" });
  add(g, { ordered_by_name: "Asif Lone", ordered_by_phone: "94190 55502", received_via: "whatsapp", order_date: today, needed_by: "", description: "24 sliding windows 4x5 ft for Block B, white profile", estimated_value: 260000, status: "in_production" });
  add(kp, { ordered_by_name: "Ritu Kapoor", ordered_by_phone: "98110 55503", received_via: "call", order_date: today, description: "2 sliding windows for the living room, replacement", estimated_value: 24000, status: "delivered", delivered_date: today });
  add(sh, { ordered_by_name: "Mehul Shah", ordered_by_phone: "98250 55501", received_via: "reference", order_date: today, description: "Showroom front: 3 fixed glass panels and 1 door", estimated_value: 95000, status: "new" });
  // Link invoices to their orders and mark the first two as sent.
  const invoices = inv.map((i, idx) => {
    const ord = rows.find((r) => r.invoice_id === i.id);
    const sent = idx < 2 ? { sent_at: `${i.invoice_date}T12:00:00.000Z`, sent_via: idx === 0 ? "whatsapp" : "email", last_sent_at: `${i.invoice_date}T12:00:00.000Z`, sends: [{ at: `${i.invoice_date}T12:00:00.000Z`, via: idx === 0 ? "whatsapp" : "email", to: "" }] } : {};
    return { ...i, ...sent, ...(ord ? { order_id: ord.id, order_number: ord.order_number, ordered_by: ord.ordered_by_name, ordered_by_phone: ord.ordered_by_phone, received_via: ord.received_via } : {}) };
  });
  return { Order: rows, Invoice: invoices };
}

// Sample commission: Rafiq brought the Greenfield Block A order (3% before GST, as the client pays).
export function seedCommissions(data) {
  const cons = data.Contractor || [];
  const rafiq = cons.find((c) => c.name === "Rafiq Dar");
  const mohan = cons.find((c) => c.name === "Mohan Lal");
  const now = new Date().toISOString();
  const terms = (c, rate) => (c ? { commission_basis: "pct_taxable", commission_rate: rate, commission_due_on: "payment", commission_to_contractor_id: c.id, commission_to_name: c.name, commission_to_phone: c.phone || "" } : {});
  const orders = (data.Order || []).map((o) => (o.id === "ord-seed1" ? { ...o, ...terms(rafiq, 3) } : o.id === "ord-seed4" ? { ...o, ...terms(mohan, 2) } : o));
  const o1 = orders.find((o) => o.id === "ord-seed1");
  const inv = o1?.invoice_id ? (data.Invoice || []).find((i) => i.id === o1.invoice_id) : null;
  const rows = [];
  if (o1 && inv && rafiq) {
    rows.push({
      id: "com-seed1", created_date: now, updated_date: now, created_by_id: "local-owner", order_id: o1.id, order_number: o1.order_number, invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name,
      contractor_id: rafiq.id, referrer_name: rafiq.name, referrer_phone: rafiq.phone || "", commission_basis: "pct_taxable", commission_rate: 3, commission_due_on: "payment", status: "active",
    });
  }
  return { Order: orders, Commission: rows, CommissionPayment: [] };
}

// Discount records for sample invoices that already carry a discount.
export function seedDiscounts(data) {
  const now = new Date().toISOString();
  const rows = (data.Invoice || [])
    .filter((i) => Number(i.discount) > 0)
    .map((i, k) => ({
      id: `dis-seed${k + 1}`, created_date: now, updated_date: now, created_by_id: "local-owner", kind: "invoice", invoice_id: i.id, invoice_number: i.invoice_number, party_id: i.party_id || "", party_name: i.party_name,
      date: i.invoice_date, amount: Number(i.discount), base: Number(i.subtotal) || 0, percent: Number(i.subtotal) ? Math.round((Number(i.discount) / Number(i.subtotal)) * 1000) / 10 : 0, reason: "negotiation", given_by: "Owner", status: "active",
    }));
  return { Discount: rows };
}
