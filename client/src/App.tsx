import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Dashboard } from './pages/Dashboard';
import { UserDashboardPage } from './pages/UserDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { TemplateEditor } from './pages/TemplateEditor';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SchemasPage } from './pages/SchemasPage';
import { AppsPage } from './pages/AppsPage';
import { AppSettingsPage } from './pages/AppSettingsPage';
import { UsersPage } from './pages/UsersPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { OrgSetupPage } from './pages/OrgSetupPage';
import { LandingPage } from './pages/LandingPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { DocsPage } from './pages/DocsPage';
import { LegacyDocsPage } from './pages/LegacyDocsPage';
import { DesignPage } from './pages/DesignPage';
import { PricingPage } from './pages/PricingPage';
import { PlatformSettingsPage } from './pages/PlatformSettingsPage';
import SDKExportPage from './pages/SDKExportPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { AdminPlansPage } from './pages/AdminPlansPage';
import { useKorGlobal } from './kor/useKorGlobal';
import { EmailsPage } from './pages/v2/EmailsPage';
import { MessagesPage } from './pages/v2/MessagesPage';
import { InboxPage } from './pages/v2/InboxPage';
import { DomainsPage } from './pages/v2/DomainsPage';
import { WebhooksPage } from './pages/v2/WebhooksPage';
import { ApiKeysPage } from './pages/v2/ApiKeysPage';
import { ApiVersionsPage } from './pages/v2/ApiVersionsPage';
import { ContactsPage } from './pages/v2/ContactsPage';
import { MarketingPage } from './pages/v2/MarketingPage';
import { NotFoundInApp } from './pages/v2/NotFoundInApp';

export default function App() {
  useKorGlobal();
  return (
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/docs/legacy" element={<LegacyDocsPage />} />
        <Route path="/design" element={<DesignPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />

        {/* Org setup — authenticated but outside main layout */}
        <Route element={<ProtectedRoute />}>
          <Route path="/org-setup" element={<OrgSetupPage />} />
        </Route>

        {/* Protected app shell */}
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="dashboard"     element={<UserDashboardPage />} />
            <Route path="templates"     element={<Dashboard />} />
            <Route path="templates/new" element={<TemplateEditor />} />
            <Route path="templates/:slug" element={<TemplateEditor />} />
            <Route path="schemas"       element={<SchemasPage />} />
            <Route path="logs"          element={<LogsPage />} />
            <Route path="settings"      element={<SettingsPage />} />
            <Route path="profile"       element={<ProfilePage />} />
            <Route path="apps"          element={<AppsPage />} />
            <Route path="apps/:id/settings" element={<AppSettingsPage />} />
            <Route path="sdk-export"    element={<SDKExportPage />} />
            <Route path="emails"        element={<EmailsPage />} />
            <Route path="messages"      element={<MessagesPage />} />
            <Route path="inbox"         element={<InboxPage />} />
            <Route path="domains"       element={<DomainsPage />} />
            <Route path="webhooks"      element={<WebhooksPage />} />
            <Route path="api-keys"      element={<ApiKeysPage />} />
            <Route path="versions"      element={<ApiVersionsPage />} />
            <Route path="contacts"      element={<ContactsPage />} />
            <Route path="marketing"     element={<MarketingPage />} />

            {/* Superadmin only */}
            <Route element={<ProtectedRoute requireSuperadmin />}>
              <Route path="admin"             element={<AdminDashboardPage />} />
              <Route path="admin/plans"       element={<AdminPlansPage />} />
              <Route path="users"             element={<UsersPage />} />
              <Route path="platform-settings" element={<PlatformSettingsPage />} />
            </Route>
            {/* Unknown signed-in pages stay inside the app instead of going to the home page. */}
            <Route path="*" element={<NotFoundInApp />} />
          </Route>
        </Route>

        {/* Catch-all → home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
