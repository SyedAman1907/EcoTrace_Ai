import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Award,
  Factory,
  HelpCircle,
  LayoutDashboard,
  MapPin,
  Package,
  PlusCircle,
  Settings,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import { Role } from './types';
import { DashboardLayout, NavItem } from './layouts/DashboardLayout';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './pages/public/AuthPages';

// Route-based lazy-loaded pages (keeps initial auth/landing bundle lightweight)
const LandingPage = lazy(() =>
  import('./pages/public/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const PublicTrackPage = lazy(() =>
  import('./pages/public/PublicTrackPage').then((m) => ({ default: m.PublicTrackPage }))
);
const VerifyCertificatePage = lazy(() =>
  import('./pages/public/VerifyCertificatePage').then((m) => ({
    default: m.VerifyCertificatePage,
  }))
);

const ContributorDashboard = lazy(() =>
  import('./pages/contributor/ContributorDashboard').then((m) => ({
    default: m.ContributorDashboard,
  }))
);
const RegisterWastePage = lazy(() =>
  import('./pages/contributor/RegisterWastePage').then((m) => ({
    default: m.RegisterWastePage,
  }))
);
const MyWasteBatchesPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.MyWasteBatchesPage,
  }))
);
const BatchTrackDetailPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.BatchTrackDetailPage,
  }))
);
const RewardWalletPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.RewardWalletPage,
  }))
);
const CertificatesPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.CertificatesPage,
  }))
);
const LeaderboardAndMapPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.LeaderboardAndMapPage,
  }))
);
const ProfileSettingsPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.ProfileSettingsPage,
  }))
);
const SupportPage = lazy(() =>
  import('./pages/contributor/ContributorPages').then((m) => ({
    default: m.SupportPage,
  }))
);

const CollectorDashboard = lazy(() =>
  import('./pages/collector/CollectorDashboard').then((m) => ({
    default: m.CollectorDashboard,
  }))
);
const RecyclerDashboard = lazy(() =>
  import('./pages/recycler/RecyclerDashboard').then((m) => ({
    default: m.RecyclerDashboard,
  }))
);
const AdminDashboard = lazy(() =>
  import('./pages/admin/AdminDashboard').then((m) => ({
    default: m.AdminDashboard,
  }))
);
const AdminApprovalsPage = lazy(() =>
  import('./pages/admin/AdminApprovalsPage').then((m) => ({
    default: m.AdminApprovalsPage,
  }))
);
const AdminIntegrationsPage = lazy(() =>
  import('./pages/admin/AdminIntegrationsPage').then((m) => ({
    default: m.AdminIntegrationsPage,
  }))
);
const AdminFleetAndDirectoryPage = lazy(() =>
  import('./pages/admin/AdminFleetAndDirectoryPage').then((m) => ({
    default: m.AdminFleetAndDirectoryPage,
  }))
);
const EcoMapPage = lazy(() =>
  import('./pages/public/EcoMapPage').then((m) => ({
    default: m.EcoMapPage,
  }))
);
const PartnershipsPage = lazy(() =>
  import('./pages/public/PartnershipsPage').then((m) => ({
    default: m.PartnershipsPage,
  }))
);
const ChatbotWidget = lazy(() =>
  import('./components/shared/ChatbotWidget').then((m) => ({
    default: m.ChatbotWidget,
  }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function PageLoader() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-sm text-muted-foreground">
      Loading module...
    </div>
  );
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 text-center">
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#22C55E] text-white text-sm"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

class SectionErrorBoundary extends React.Component<
  { children: React.ReactNode; silent?: boolean },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; silent?: boolean }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      if (this.props.silent) return null;
      return (
        <div className="min-h-[40vh] flex items-center justify-center p-6 text-center">
          <div className="space-y-3 max-w-md rounded-2xl border border-border bg-card p-6">
            <h2 className="text-base font-bold">This section encountered an error</h2>
            <button
              onClick={() => this.setState({ hasError: false })}
              className="px-4 py-2 rounded-xl bg-[#22C55E] text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: Role[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-sm">Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

const CONTRIBUTOR_NAV: NavItem[] = [
  { label: 'Overview', to: '/contributor', icon: LayoutDashboard },
  { label: 'Register Waste', to: '/contributor/register-waste', icon: PlusCircle },
  { label: 'My Waste', to: '/contributor/batches', icon: Package },
  { label: 'Track Pickup', to: '/track', icon: Award },
  { label: 'EcoMap', to: '/ecomap', icon: MapPin },
  { label: 'EcoRewards', to: '/contributor/rewards', icon: Wallet },
  { label: 'Community', to: '/contributor/explore', icon: Award },
  { label: 'Profile', to: '/contributor/profile', icon: Settings },
  { label: 'Help', to: '/contributor/support', icon: HelpCircle },
];

const COLLECTOR_NAV: NavItem[] = [
  { label: 'Overview', to: '/collector', icon: Truck },
  { label: 'EcoMap', to: '/ecomap', icon: MapPin },
  { label: 'Profile', to: '/collector/profile', icon: Settings },
];

const RECYCLER_NAV: NavItem[] = [
  { label: 'Overview', to: '/recycler', icon: Factory },
  { label: 'EcoMap', to: '/ecomap', icon: MapPin },
  { label: 'Profile', to: '/recycler/profile', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: ShieldCheck },
  { label: 'Users & Approvals', to: '/admin/approvals', icon: Award },
  { label: 'Recycling Network', to: '/admin/fleet-directory', icon: Truck },
  { label: 'System Health', to: '/admin/integrations', icon: Factory },
  { label: 'EcoMap', to: '/ecomap', icon: MapPin },
  { label: 'Settings', to: '/admin/profile', icon: Settings },
];

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <LanguageProvider>
              <SocketProvider>
                <BrowserRouter>
                  <SectionErrorBoundary>
                    <Suspense fallback={<PageLoader />}>
                      <Routes>
                    {/* Public Routes */}
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/verify-email" element={<VerifyEmailPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/track" element={<PublicTrackPage />} />
                    <Route path="/track/:identifier" element={<PublicTrackPage />} />
                    <Route path="/ecomap" element={<EcoMapPage />} />
                    <Route path="/partnerships" element={<PartnershipsPage />} />
                    <Route
                      path="/verify-certificate/:certificateNumber"
                      element={<VerifyCertificatePage />}
                    />

                    {/* Contributor Portal */}
                    <Route
                      path="/contributor"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Waste Contributor Portal" navItems={CONTRIBUTOR_NAV}>
                            <ContributorDashboard />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/register-waste"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Register Waste" navItems={CONTRIBUTOR_NAV}>
                            <RegisterWastePage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/batches"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="My Waste Batches" navItems={CONTRIBUTOR_NAV}>
                            <MyWasteBatchesPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/track/:batchNumber"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Live Waste Tracking" navItems={CONTRIBUTOR_NAV}>
                            <BatchTrackDetailPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/rewards"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Reward Wallet" navItems={CONTRIBUTOR_NAV}>
                            <RewardWalletPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/certificates"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Recycling Certificates" navItems={CONTRIBUTOR_NAV}>
                            <CertificatesPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/explore"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Centers & Leaderboard" navItems={CONTRIBUTOR_NAV}>
                            <LeaderboardAndMapPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/profile"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Profile & Settings" navItems={CONTRIBUTOR_NAV}>
                            <ProfileSettingsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/contributor/support"
                      element={
                        <ProtectedRoute allowedRoles={['CONTRIBUTOR', 'ADMIN']}>
                          <DashboardLayout title="Help & Support" navItems={CONTRIBUTOR_NAV}>
                            <SupportPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />

                    {/* Collector Portal */}
                    <Route
                      path="/collector"
                      element={
                        <ProtectedRoute allowedRoles={['COLLECTOR', 'ADMIN']}>
                          <DashboardLayout title="Waste Collector Portal" navItems={COLLECTOR_NAV}>
                            <CollectorDashboard />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/collector/profile"
                      element={
                        <ProtectedRoute allowedRoles={['COLLECTOR', 'ADMIN']}>
                          <DashboardLayout title="Profile & Settings" navItems={COLLECTOR_NAV}>
                            <ProfileSettingsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />

                    {/* Recycling Center Portal */}
                    <Route
                      path="/recycler"
                      element={
                        <ProtectedRoute allowedRoles={['RECYCLING_CENTER', 'ADMIN']}>
                          <DashboardLayout title="Recycling Center Portal" navItems={RECYCLER_NAV}>
                            <RecyclerDashboard />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/recycler/profile"
                      element={
                        <ProtectedRoute allowedRoles={['RECYCLING_CENTER', 'ADMIN']}>
                          <DashboardLayout title="Profile & Settings" navItems={RECYCLER_NAV}>
                            <ProfileSettingsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />

                    {/* Admin Portal */}
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Administrator Portal" navItems={ADMIN_NAV}>
                            <AdminDashboard />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/approvals"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Approval Management" navItems={ADMIN_NAV}>
                            <AdminApprovalsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/integrations"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Integration Health" navItems={ADMIN_NAV}>
                            <AdminIntegrationsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/fleet-directory"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Fleet & Facility Directory" navItems={ADMIN_NAV}>
                            <AdminFleetAndDirectoryPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/explore"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Centers & Leaderboard" navItems={ADMIN_NAV}>
                            <LeaderboardAndMapPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/profile"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <DashboardLayout title="Profile & Settings" navItems={ADMIN_NAV}>
                            <ProfileSettingsPage />
                          </DashboardLayout>
                        </ProtectedRoute>
                      }
                    />

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                    </Suspense>
                  </SectionErrorBoundary>
                  <SectionErrorBoundary silent>
                    <Suspense fallback={null}>
                      <ChatbotWidget />
                    </Suspense>
                  </SectionErrorBoundary>
                </BrowserRouter>
              </SocketProvider>
            </LanguageProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
