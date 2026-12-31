import { createRootRoute, createRoute, Outlet, Link } from "@tanstack/react-router";
import { Toaster } from "sonner";
import AppShell from "@/components/layout/AppShell";

function Root() {
  return (
    <>
      <Outlet />
      <Toaster richColors position="top-center" />
    </>
  );
}

function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="font-heading text-lg">Page not found</p>
      <Link to="/" className="mt-3 inline-block text-sm font-semibold underline">
        Go to overview
      </Link>
    </div>
  );
}

export const rootRoute = createRootRoute({ component: Root, notFoundComponent: NotFound });
export const shellRoute = createRoute({ getParentRoute: () => rootRoute, id: "shell", component: AppShell });

export const page = (path, component) => createRoute({ getParentRoute: () => shellRoute, path, component });
