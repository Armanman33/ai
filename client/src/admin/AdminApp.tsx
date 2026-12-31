import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ToastProvider } from '../context/ToastContext';
import { AdminAuthProvider, useAdminAuth } from './AdminAuthContext';
import { AdminLayout } from './AdminLayout';
import { AccountPage } from './pages/AccountPage';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuditPage } from './pages/AuditPage';
import { ClaimsPage } from './pages/ClaimsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { ItemsPage } from './pages/ItemsPage';
import { LoginPage } from './pages/LoginPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OperatorsPage } from './pages/OperatorsPage';
import { RahbarOwnerPage } from './pages/RahbarOwnerPage';
import { RahbarShipmentsPage } from './pages/RahbarShipmentsPage';
import { RahbarSmsPage } from './pages/RahbarSmsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SystemPage } from './pages/SystemPage';
import { UsersPage } from './pages/UsersPage';
import { Card, EmptyState } from './ui';

/** هر مسیر فقط برای مدیری که مجوز مربوطه را دارد باز می‌شود (کنترل اصلی دسترسی همیشه در سرور است) */
const Guard: React.FC<{ permission: string; children: React.ReactNode }> = ({ permission, children }) => {
  const { can } = useAdminAuth();
  if (!can(permission)) {
    return (
      <Card>
        <EmptyState title="دسترسی ندارید" hint="نقش شما به این بخش اجازه‌ی ورود نمی‌دهد. اگر لازم است با مدیر اصلی صحبت کنید." />
      </Card>
    );
  }
  return <>{children}</>;
};

const Protected: React.FC = () => {
  const { status } = useAdminAuth();
  const loc = useLocation();
  if (status === 'loading') {
    return (
      <div className="min-h-screen grid place-items-center bg-[#f7f7f5]" role="status" aria-label="در حال بارگذاری">
        <Loader2 className="w-7 h-7 animate-spin text-neutral-400" />
      </div>
    );
  }
  if (status === 'anon') return <Navigate to="/admin/login" replace state={{ from: loc.pathname }} />;
  return <AdminLayout />;
};

const Home: React.FC = () => {
  const { can } = useAdminAuth();
  if (can('dashboard.view')) return <DashboardPage />;
  return (
    <Card>
      <EmptyState title="به پنل مدیریت خوش آمدید" hint="از منوی کناری بخش مورد نظر را انتخاب کنید." />
    </Card>
  );
};

const AdminRoutes: React.FC = () => (
  <Routes>
    <Route path="login" element={<LoginPage />} />
    <Route element={<Protected />}>
      <Route index element={<Home />} />
      <Route path="analytics" element={<Guard permission="analytics.view"><AnalyticsPage /></Guard>} />
      <Route path="users" element={<Guard permission="users.view"><UsersPage /></Guard>} />
      <Route path="items" element={<Guard permission="items.view"><ItemsPage /></Guard>} />
      <Route path="alerts" element={<Guard permission="alerts.view"><AlertsPage /></Guard>} />
      <Route path="reports" element={<Guard permission="reports.view"><ReportsPage /></Guard>} />
      <Route path="claims" element={<Guard permission="claims.view"><ClaimsPage /></Guard>} />
      <Route path="deliveries" element={<Guard permission="deliveries.view"><DeliveriesPage /></Guard>} />
      <Route path="notifications" element={<Guard permission="notifications.view"><NotificationsPage /></Guard>} />
      <Route path="audit" element={<Guard permission="audit.view"><AuditPage /></Guard>} />
      <Route path="operators" element={<Guard permission="operators.manage"><OperatorsPage /></Guard>} />
      <Route path="rahbar" element={<Guard permission="operators.manage"><RahbarOwnerPage /></Guard>} />
      <Route path="rahbar/shipments" element={<Guard permission="operators.manage"><RahbarShipmentsPage /></Guard>} />
      <Route path="rahbar/sms" element={<Guard permission="operators.manage"><RahbarSmsPage /></Guard>} />
      <Route path="system" element={<Guard permission="system.view"><SystemPage /></Guard>} />
      <Route path="account" element={<AccountPage />} />
      <Route path="*" element={<Card><EmptyState title="صفحه پیدا نشد" /></Card>} />
    </Route>
  </Routes>
);

/** پنل مدیریت کاملاً جدا از اپ عمومی است: Provider و احراز هویت خودش را دارد و در یک chunk جدا بارگذاری می‌شود. */
const AdminApp: React.FC = () => (
  <ToastProvider>
    <AdminAuthProvider>
      <AdminRoutes />
    </AdminAuthProvider>
  </ToastProvider>
);

export default AdminApp;
