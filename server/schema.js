// What each record holds. Shown to Claude by describe_data and used to check imports.
export const ENTITIES = {
  Party: { about: "Customer (client) billed on invoices", required: ["name"], fields: "name, contact_person, phone, email, gstin, billing_address, city, state, pincode, credit_limit, opening_balance, status(active|inactive), notes" },
  Supplier: { about: "Vendor the factory buys from", required: ["name"], fields: "name, contact_person, phone, email, gstin, city, state, materials_supplied, payment_terms, status, notes" },
  Product: { about: "Stock item or finished door/window", required: ["name"], fields: "name, sku, category(UPVC Profile|Glass|Hardware|Finished Door|Finished Window|Other), unit(mtr|sqft|pcs|kg|set), hsn_code, gst_rate, purchase_price, selling_price, stock_qty, min_stock, location, status" },
  StockMovement: { about: "Stock register line", required: ["product_id", "type", "quantity"], fields: "product_id, product_name, type(in|out|adjustment), quantity, unit, reference, party_name, date, notes" },
  Invoice: { about: "GST tax invoice. Use create_invoice, not import, so totals and tax are right", required: ["invoice_number", "invoice_date", "items"], fields: "invoice_number, party_id, party_name, party_gstin, party_address, invoice_date, due_date, place_of_supply, tax_mode(intra|inter), items[{product_id, description, hsn_code, qty, unit, rate, gst_rate, amount}], subtotal, discount, taxable_value, cgst, sgst, igst, total, paid_amount, status(unpaid|partial|paid|cancelled), notes, eway_bill_number" },
  Payment: { about: "Money received against an invoice. Use record_invoice_payment", required: ["invoice_id", "amount"], fields: "invoice_id, invoice_number, party_name, amount, date, mode(cash|bank|upi|cheque), reference, notes" },
  EWayBill: { about: "E-way bill for a dispatch", required: ["ewb_number"], fields: "ewb_number, invoice_id, invoice_number, party_name, generated_date, valid_until, vehicle_number, transporter, distance_km, goods_value, from_place, to_place, status" },
  Staff: { about: "Employee on payroll", required: ["name"], fields: "name, role, department, phone, email, address, join_date, employment_type(full_time|contract|part_time), monthly_salary, daily_wage, status(active|inactive), notes" },
  Attendance: { about: "One staff member, one day. Use mark_attendance", required: ["staff_id", "date", "status"], fields: "staff_id, staff_name, date, status(present|absent|half_day|leave), check_in, check_out, overtime_hours, notes" },
  Payroll: { about: "Monthly pay record. Use run_payroll", required: ["staff_id", "month"], fields: "staff_id, staff_name, month(YYYY-MM), days_present, days_payable, basic, allowances, overtime_amount, deductions, advance, net_pay, status(draft|paid), paid_date" },
  StaffPayment: { about: "Salary or advance paid to staff. Use pay_staff", required: ["staff_id", "amount"], fields: "staff_id, staff_name, amount, date, type(salary|advance|bonus|other), mode, month, reference, notes" },
  ExpenseCategory: { about: "Expense head", required: ["name"], fields: "name, status" },
  Expense: { about: "Factory expense. Use add_expenses", required: ["amount", "date"], fields: "date, description, category_id, category_name, amount, paid_to, mode(cash|bank|upi|cheque), reference, notes" },
  Site: { about: "Customer installation site", required: ["name"], fields: "name, party_id, party_name, address, city, stage(survey|measurement|fabrication|delivery|installation|finishing|handover), status(active|on_hold|completed), start_date, target_date, value, progress(0-100), contact_name, contact_phone, hold_reason, notes, lat, lng, radius(m), start_time(HH:MM), last_update" },
  SiteAssignment: { about: "Staff member deployed to a site. Use assign_to_site", required: ["site_id", "staff_id"], fields: "site_id, site_name, staff_id, staff_name, role(supervisor|fitter|technician|helper|driver), from_date, to_date, active" },
  SiteUpdate: { about: "Daily progress report from a site", required: ["site_id", "date", "note"], fields: "site_id, date, staff_id, staff_name, progress, note, photos[], stage_from, stage_to" },
  SiteIssue: { about: "Problem at a site", required: ["site_id", "title"], fields: "site_id, site_name, title, details, priority(low|medium|high|critical), blocking, assigned_staff_id, assigned_staff_name, reported_by, reported_date, due_date, status(open|resolved), resolution, resolved_date, resolved_by, photos[]" },
  SitePending: { about: "Something still pending at a site", required: ["site_id", "title"], fields: "site_id, site_name, title, type(material|measurement|work|payment|approval|other), owner_staff_id, owner_staff_name, due_date, notes, done, done_date, done_by" },
  SiteCheckin: { about: "GPS check-in or check-out at a site", required: ["person_id", "site_id", "kind", "date", "time"], fields: "person_id, person_name, person_type(staff|contractor), site_id, site_name, kind(in|out), date, time(HH:MM), at(ISO), lat, lng, accuracy, distance_m, within" },
  TrackingConsent: { about: "A person agreed to location at check-in", required: ["person_id"], fields: "person_id, person_type, person_name, at, text" },
  Contractor: { about: "Outside contractor or crew", required: ["name"], fields: "name, firm, trade, phone, team_size, default_basis(day|sqft|fixed), default_rate, id_proof, status, notes" },
  ContractorJob: { about: "A contractor hired for a site. Use hire_contractor", required: ["contractor_id", "site_id", "basis", "rate"], fields: "contractor_id, contractor_name, site_id, site_name, basis(day|sqft|fixed), rate, planned_qty, scope, start_date, status(active|done)" },
  ContractorLog: { about: "Work done by a contractor. Use log_contractor_work", required: ["job_id", "date"], fields: "job_id, contractor_id, contractor_name, site_id, site_name, date, days, sqft, percent, amount, workers, note" },
  ContractorPayment: { about: "Money paid to a contractor. Use pay_contractor", required: ["contractor_id", "amount"], fields: "contractor_id, contractor_name, job_id, site_id, site_name, amount, date, mode, type(payment|advance), reference, notes" },
  AppUser: { about: "App login. Use save_login (PINs are hashed)", required: ["name", "phone", "role"], fields: "name, phone(10 digits), role(owner|supervisor|staff|contractor), staff_id, contractor_id, active, last_login" },
};

export const describeText = () =>
  Object.entries(ENTITIES)
    .map(([k, v]) => `${k}: ${v.about}.\n  fields: ${v.fields}\n  required: ${v.required.join(", ")}`)
    .join("\n") +
  "\nEvery record also has id, created_date, updated_date. Dates are YYYY-MM-DD. Money is in rupees.";
