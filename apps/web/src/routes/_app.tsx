import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { Navbar } from "@/components/navigation/navbar";

export const Route = createFileRoute("/_app")({ component: SignedInLayout });

/**
 * Frame shared by every signed-in page. The navbar lives here, not inside each page, so changing
 * pages keeps it mounted and only the content is rendered again.
 */
function SignedInLayout() {
  return (
    <ProtectedRoute>
      <div className="relative min-h-svh bg-background">
        <Navbar />
        <Outlet />
      </div>
    </ProtectedRoute>
  );
}
