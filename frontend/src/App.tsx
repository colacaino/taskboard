import type React from "react"
import { lazy, Suspense } from "react"
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom"
import { Toaster } from "react-hot-toast"
import { AuthProvider, useAuth } from "./contexts/AuthContext"
import { WorkspaceProvider } from "./contexts/WorkspaceContext"
import { ThemeProvider } from "./contexts/ThemeContext"
import { SocketProvider } from "./contexts/SocketContext"
import { HomePage } from "./components/home/HomePage"
import { ErrorBoundary } from "./components/ErrorBoundary"
import { PageLoader } from "./components/ui"
import { NotFoundPage } from "./pages/NotFoundPage"

const named = <T extends string>(loader: () => Promise<Record<T, React.ComponentType>>, name: T) =>
  lazy(() => loader().then((module) => ({ default: module[name] })))

const AppShell = lazy(() => import("./components/layout/AppShell").then((module) => ({ default: module.AppShell })))
const AuthPage = named(() => import("./components/auth/AuthPage"), "AuthPage")
const ResetPasswordPage = named(() => import("./components/auth/ResetPasswordPage"), "ResetPasswordPage")
const OAuthCallbackPage = named(() => import("./components/auth/OAuthCallbackPage"), "OAuthCallbackPage")
const Dashboard = named(() => import("./components/dashboard/Dashboard"), "Dashboard")
const MyTasksPage = named(() => import("./components/dashboard/MyTasksPage"), "MyTasksPage")
const KanbanPage = named(() => import("./components/kanban/KanbanPage"), "KanbanPage")
const AdminPage = named(() => import("./components/admin/AdminPage"), "AdminPage")
const AcceptInvitationPage = lazy(() => import("./pages/AcceptInvitationPage"))
const CompanyInvitationPage = lazy(() => import("./pages/CompanyInvitationPage"))
const WorkspaceSettingsPage = lazy(() => import("./pages/WorkspaceSettingsPage"))
const UpgradePage = lazy(() => import("./pages/UpgradePage"))
const AccountPage = lazy(() => import("./pages/AccountPage"))
const ClientApprovalPage = named(() => import("./pages/ClientApprovalPage"), "ClientApprovalPage")
const LegalPage = lazy(() => import("./pages/LegalPage").then((module) => ({ default: module.LegalPage })))

const ProtectedLayout = () => {
  const { state } = useAuth()
  const location = useLocation()

  if (!state.isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />
  }

  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </AppShell>
  )
}

const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state } = useAuth()
  const location = useLocation()

  if (state.isAuthenticated) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from || "/dashboard"} replace />
  }

  return <>{children}</>
}

const SuperAdminOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state } = useAuth()
  if (state.user?.role !== "superadmin") return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function AppContent() {
  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<PublicRoute><HomePage /></PublicRoute>} />
          <Route path="/auth" element={<PublicRoute><AuthPage /></PublicRoute>} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/reset-password/:token" element={<PublicRoute><ResetPasswordPage /></PublicRoute>} />
          <Route path="/terminos" element={<LegalPage doc="terms" />} />
          <Route path="/privacidad" element={<LegalPage doc="privacy" />} />

          <Route path="/aprobar/:token" element={<ClientApprovalPage />} />

          <Route path="/invitations/:token" element={<AcceptInvitationPage />} />

          <Route path="/empresa/:token" element={<CompanyInvitationPage />} />

          <Route element={<ProtectedLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/my-tasks" element={<MyTasksPage />} />
            <Route path="/board/:boardId" element={<KanbanPage />} />
            <Route path="/workspace/settings" element={<WorkspaceSettingsPage />} />
            <Route path="/workspace/upgrade" element={<UpgradePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/admin" element={<SuperAdminOnly><AdminPage /></SuperAdminOnly>} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </Router>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <SocketProvider>
            <WorkspaceProvider>
              <Toaster
                position="bottom-right"
                toastOptions={{
                  duration: 3000,
                  style: {
                    background: "var(--ink)",
                    color: "var(--canvas)",
                    fontSize: "0.875rem",
                    borderRadius: "6px",
                    padding: "8px 12px",
                  },
                  success: { iconTheme: { primary: "#ffb627", secondary: "#2b1d00" } },
                  error: { duration: 5000, iconTheme: { primary: "#ff7a66", secondary: "#2a0904" } },
                }}
              />
              <AppContent />
            </WorkspaceProvider>
          </SocketProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}

export default App
