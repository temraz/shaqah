import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Building2, CalendarDays, Heart, Home, KeyRound, LayoutDashboard, Search, Settings, ShieldCheck } from 'lucide-react';
import { AppShell, type NavItem } from '@/layouts/AppShell';
import { HOME, PublicShell } from '@/layouts/PublicShell';
import { useSession } from '@/api/session';
import type { Role } from '@/api/types';
import { LoadingView } from '@/components/ui';
import { OwnersPage } from '@/features/landing/OwnersPage';
import { LandingPage } from '@/features/landing/LandingPage';
import { LoginPage, RegisterPage } from '@/features/auth/AuthPages';
import { BrowsePage } from '@/features/tenant/BrowsePage';
import { ApartmentPage } from '@/features/tenant/ApartmentPage';
import { AreaPage, AreasIndexPage } from '@/features/tenant/AreaPage';
import { MyVisitsPage, SavedPage } from '@/features/tenant/TenantPages';
import { MyRentalsPage, RentalPage } from '@/features/tenant/RentalPages';
import { OwnerHomePage } from '@/features/owner/OwnerHomePage';
import { ListingFormPage } from '@/features/owner/ListingFormPage';
import { OwnerApartmentPage, PublishPage } from '@/features/owner/OwnerApartmentPage';
import { ContractFormPage, ContractPage } from '@/features/owner/RentPages';
import { ContractBuilderPage } from '@/features/contracts/ContractBuilder';
import { BrokerApartmentPage, BrokerApartmentsPage, LostPage, OpportunityPage } from '@/features/broker/BrokerPages';
import { AdminPage } from '@/features/admin/AdminPage';
import { DashboardPage } from '@/features/admin/DashboardPage';
import { PrivacyPage, TermsPage } from '@/features/legal/LegalPages';
import { SettingsPage } from '@/features/admin/SettingsPage';

function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { me, ready } = useSession();
  const loc = useLocation();
  if (!ready) return <LoadingView full />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (me.role !== role) return <Navigate to={HOME[me.role]} replace />;
  return <>{children}</>;
}

function OwnerShell() {
  // Owners manage everything from the dashboard and each apartment's page.
  return <AppShell items={[{ to: '/owner', label: 'Home', icon: Home, end: true }]} home="/owner" />;
}

function TenantShell() {
  const items: NavItem[] = [
    { to: '/tenant', label: 'Explore', icon: Search, end: true },
    { to: '/tenant/saved', label: 'Saved', icon: Heart },
    { to: '/tenant/visits', label: 'My visits', icon: CalendarDays },
    { to: '/tenant/rentals', label: 'My rental', icon: KeyRound },
  ];
  return <AppShell items={items} home="/tenant" />;
}

function BrokerShell() {
  // For now brokers work from their apartments only: each apartment page has its board.
  return <AppShell items={[{ to: '/broker', label: 'Apartments', icon: Building2, end: true }]} home="/broker" />;
}

function AdminShell() {
  return (
    <AppShell
      items={[
        { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/admin/managers', label: 'Property managers', icon: ShieldCheck },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
      ]}
      home="/admin"
    />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicShell />}>
        <Route index element={<LandingPage />} />
        <Route path="owners" element={<OwnersPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="showcase/management" element={<Navigate to="/" replace />} />
        <Route path="apartments" element={<BrowsePage />} />
        <Route path="apartments/:id" element={<ApartmentPage />} />
        <Route path="rent" element={<AreasIndexPage />} />
        <Route path="rent/:slug" element={<AreaPage />} />
        <Route path="rent/:slug/:furn" element={<AreaPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
      </Route>

      <Route
        path="owner"
        element={
          <RequireRole role="owner">
            <OwnerShell />
          </RequireRole>
        }
      >
        <Route index element={<OwnerHomePage />} />
        <Route path="apartments/new" element={<ListingFormPage />} />
        <Route path="apartments/:id" element={<OwnerApartmentPage />} />
        <Route path="apartments/:id/preview" element={<ApartmentPage base="/owner" />} />
        <Route path="apartments/:id/edit/:step" element={<ListingFormPage />} />
        <Route path="apartments/:id/publish" element={<PublishPage />} />
        <Route path="rent" element={<Navigate to="/owner" replace />} />
        <Route path="contracts" element={<Navigate to="/owner" replace />} />
        <Route path="contracts/new" element={<ContractFormPage />} />
        <Route path="contracts/:id" element={<ContractPage />} />
        <Route path="contracts/:id/edit" element={<ContractBuilderPage />} />
      </Route>

      <Route
        path="tenant"
        element={
          <RequireRole role="tenant">
            <TenantShell />
          </RequireRole>
        }
      >
        <Route index element={<BrowsePage base="/tenant/apartments" />} />
        <Route path="apartments" element={<Navigate to="/tenant" replace />} />
        <Route path="apartments/:id" element={<ApartmentPage base="/tenant" />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="visits" element={<MyVisitsPage />} />
        <Route path="rentals" element={<MyRentalsPage />} />
        <Route path="rentals/:id" element={<RentalPage />} />
      </Route>

      <Route
        path="broker"
        element={
          <RequireRole role="broker">
            <BrokerShell />
          </RequireRole>
        }
      >
        <Route index element={<BrokerApartmentsPage />} />
        <Route path="opportunities" element={<Navigate to="/broker" replace />} />
        <Route path="opportunities/:id" element={<OpportunityPage />} />
        <Route path="apartments" element={<Navigate to="/broker" replace />} />
        <Route path="apartments/:id" element={<BrokerApartmentPage />} />
        <Route path="apartments/:id/preview" element={<ApartmentPage base="/broker" />} />
        <Route path="apartments/:id/lost" element={<LostPage />} />
        <Route path="lost" element={<Navigate to="/broker" replace />} />
        <Route path="contracts/:id" element={<ContractBuilderPage />} />
      </Route>

      <Route
        path="admin"
        element={
          <RequireRole role="admin">
            <AdminShell />
          </RequireRole>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="managers" element={<AdminPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
