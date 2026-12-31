# LeCasa ERP

Operations app for a UPVC doors and windows factory: parties, suppliers, GST invoices, stock, e-way bills, expenses, staff, attendance and payroll.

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
