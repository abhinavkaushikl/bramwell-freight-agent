import { lazy, Suspense } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { page as pageV } from "./motion.ts";
import { DataProvider } from "./hooks/useData.tsx";
import { SessionProvider } from "./hooks/useSession.tsx";
import { AuthProvider, useAuth } from "./hooks/useAuth.tsx";
import { useRoute } from "./hooks/useRoute.ts";
import { ToastProvider } from "./components/Toast.tsx";
import { Shell } from "./components/Shell.tsx";
import { ErrorBoundary, SkeletonList } from "./components/ui.tsx";

const CommandCentre = lazy(() => import("./pages/CommandCentre.tsx"));
const BookingStudio = lazy(() => import("./pages/BookingStudio.tsx"));
const Approvals = lazy(() => import("./pages/Approvals.tsx"));
const OperationsMonitor = lazy(() => import("./pages/OperationsMonitor.tsx"));
const CommunicationCentre = lazy(() => import("./pages/CommunicationCentre.tsx"));
const Activity = lazy(() => import("./pages/Activity.tsx"));
const AgentMonitor = lazy(() => import("./pages/AgentMonitor.tsx"));
const LoginPage = lazy(() => import("./components/auth/LoginPage.tsx"));

function Router() {
  const route = useRoute();
  return (
    <Shell page={route.page}>
      <ErrorBoundary>
        <Suspense fallback={<SkeletonList rows={6} />}>
          <AnimatePresence mode="wait">
            <motion.div key={route.page} variants={pageV} initial="initial" animate="enter" exit="exit">
              {route.page === "command" && <CommandCentre selected={route.id} />}
              {route.page === "mail" && <CommunicationCentre selected={route.id} />}
              {route.page === "studio" && <BookingStudio selected={route.id} />}
              {route.page === "approvals" && <Approvals />}
              {route.page === "analytics" && <OperationsMonitor />}
              {route.page === "activity" && <Activity />}
              {route.page === "monitor" && <AgentMonitor sub={route.id} />}
            </motion.div>
          </AnimatePresence>
        </Suspense>
      </ErrorBoundary>
    </Shell>
  );
}

/** Nothing that loads booking data mounts until the server confirms a session. */
function Gate() {
  const { status } = useAuth();
  if (status === "checking") return <div className="auth-boot" aria-busy="true" />;
  if (status === "anonymous") return <Suspense fallback={<div className="auth-boot" aria-busy="true" />}><LoginPage /></Suspense>;
  return (
    <SessionProvider>
      <DataProvider>
        <Router />
      </DataProvider>
    </SessionProvider>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
    <ToastProvider>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </ToastProvider>
    </MotionConfig>
  );
}
