import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider, createRouter, createHashHistory } from "@tanstack/react-router";
import "@/index.css";
import { rootRoute, shellRoute } from "@/routes/root";
import { Route as DashboardRoute } from "@/routes/dashboard";
import { PartiesRoute, SuppliersRoute } from "@/routes/directory";
import { PartyDetailRoute } from "@/routes/partyDetail";
import { ProformasRoute, NewProformaRoute, ProformaDetailRoute, CreditNotesRoute, NewCreditNoteRoute, CreditNoteDetailRoute, ChallansRoute, NewChallanRoute, ChallanDetailRoute } from "@/routes/salesDocs";
import { InvoicesRoute, NewInvoiceRoute, InvoiceDetailRoute } from "@/routes/invoices";
import { StockRoute, EwayRoute, ExpensesRoute } from "@/routes/operations";
import { SitesRoute, SiteDetailRoute, TeamBoardRoute } from "@/routes/sites";
import { ContractorsRoute, ContractorProfileRoute } from "@/routes/contractors";
import { CheckinRoute, TrackingRoute } from "@/routes/tracking";
import { ReportRoute, MyHistoryRoute } from "@/routes/field";
import { UsersRoute } from "@/routes/users";
import { CompanyRoute } from "@/routes/company";
import { PaymentsRoute } from "@/routes/payments";
import { OrdersRoute } from "@/routes/orders";
import { DiscountsRoute } from "@/routes/discounts";
import { StaffRoute, StaffProfileRoute, AttendanceRoute, PayrollRoute } from "@/routes/people";

const routeTree = rootRoute.addChildren([
  shellRoute.addChildren([
    DashboardRoute, PartiesRoute, PartyDetailRoute, OrdersRoute, DiscountsRoute, SuppliersRoute, InvoicesRoute, NewInvoiceRoute, InvoiceDetailRoute, ProformasRoute, NewProformaRoute, ProformaDetailRoute, CreditNotesRoute, NewCreditNoteRoute, CreditNoteDetailRoute, ChallansRoute, NewChallanRoute, ChallanDetailRoute,
    StockRoute, EwayRoute, ExpensesRoute, SitesRoute, SiteDetailRoute, TeamBoardRoute, ContractorsRoute, ContractorProfileRoute, CheckinRoute, TrackingRoute, ReportRoute, MyHistoryRoute, UsersRoute, CompanyRoute, PaymentsRoute, StaffRoute, StaffProfileRoute, AttendanceRoute, PayrollRoute,
  ]),
]);

// Hash URLs (#/invoices) so the app works from any folder or static host.
const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: false });

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
