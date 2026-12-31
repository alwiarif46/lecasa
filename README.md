# LeCasa ERP

Operations app for a UPVC doors and windows factory: parties, suppliers, GST invoices, stock, e-way bills, expenses, staff, attendance, payroll and site management.

## Sites

- **Site status** (`#/sites`): every site with a health flag (on track, needs attention, blocked), an attention list of overdue items, open blockers, silent sites and unassigned sites.
- **Site page**: stage, daily updates with photos, issues (priority, blocking, who fixes it), pending items with owner and due date, team, and one timeline.
- **Team board** (`#/team`): who works at which site and how many open items each person owns.

- **Contractors** (`#/contractors`): outside crews hired per site, paid by the day (days × rate), per sqft (sqft × rate) or a fixed amount (earned as % finished). Each contractor has jobs, a work log, payments and a balance due. Contractors show on the site page, the team board and the site timeline.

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
