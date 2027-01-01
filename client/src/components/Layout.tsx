import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { SidebarProvider } from '@/coss/components/sidebar';
import { ToastProvider } from '@/coss/components/toast';
import { VerificationBanner } from './VerificationBanner';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { AppSidebar } from '../shell/AppSidebar';
import { CommandMenu } from '../shell/CommandMenu';
import { AppIconDialog } from '../shell/AppIconDialog';
import { useWorkspace } from '../shell/workspace';
import { ConfirmHost } from '../shell/kit';

/** The signed-in app: coss ui sidebar, page area, command menu, toasts and the app icon dialog. */
export function Layout() {
  const { fetchMe, fetchPlatformRequirements } = useAuthStore();
  const { sidebarOpen, setSidebarOpen } = useUIStore();
  useWorkspace();

  useEffect(() => {
    void fetchMe();
    void fetchPlatformRequirements();
  }, [fetchMe, fetchPlatformRequirements]);

  return (
    <ToastProvider>
      <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} className="h-svh overflow-hidden bg-background">
        <AppSidebar />
        {/* Same as coss ui's SidebarInset, as a div: each page has its own <main>. */}
        <div data-slot="sidebar-inset" className="relative flex w-full min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <div className="flex h-svh min-w-0 flex-col overflow-y-auto">
            <VerificationBanner />
            <Outlet />
          </div>
        </div>
        <CommandMenu />
        <AppIconDialog />
        <ConfirmHost />
      </SidebarProvider>
    </ToastProvider>
  );
}
