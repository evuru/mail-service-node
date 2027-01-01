import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Check, ChevronsUpDown, LogOut, Plus, Settings, UserCircle, Palette, Boxes, UserPlus, Lock, RefreshCw,
} from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from '@/coss/components/sidebar';
import {
  Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger,
} from '@/coss/components/menu';
import { toastManager } from '@/coss/components/toast';
import { KornektMorph, LOGO_CYCLE, LOGO_MORPH_MS, Logo } from '../kor/ui';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { useAccountStore } from '../store/accountStore';
import { NAV } from './nav';
import { AppIcon } from './appIcon';
import { usePlan } from './usePlan';
import { signOutAll, signOutCurrent, switchAccount } from './workspace';
import { openAppIconDialog } from './AppIconDialog';

function Avatar({ name, src, size = 'size-8' }: { name: string; src?: string; size?: string }) {
  return src ? (
    <img src={src} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${size} inline-flex shrink-0 items-center justify-center rounded-full bg-kor-gradient font-semibold text-white text-xs`}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Top of the sidebar: which app you are working in, and switching between apps. */
function AppSwitcher() {
  const { apps, selectedApp, setSelectedApp } = useAppStore();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <Menu>
      <MenuTrigger
        render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}
        aria-label="Switch app"
      >
        {selectedApp ? <AppIcon name={selectedApp.app_name} icon={selectedApp.icon} size="sm" /> : (
          <span className="inline-flex size-7 items-center justify-center rounded-lg border border-dashed text-muted-foreground"><Plus className="size-3.5" /></span>
        )}
        <span className="grid flex-1 text-start leading-tight">
          <span className="truncate font-medium text-foreground text-sm">{selectedApp?.app_name ?? 'No app yet'}</span>
          <span className="truncate text-muted-foreground text-xs">
            {selectedApp ? `${apps.length} app${apps.length === 1 ? '' : 's'} · ${selectedApp.my_role ?? 'owner'}` : 'Create one to start'}
          </span>
        </span>
        <ChevronsUpDown className="ms-auto size-4 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" side={isMobile ? 'bottom' : 'right'} className="w-72">
        <MenuGroup>
          <MenuGroupLabel>Apps</MenuGroupLabel>
          {apps.length === 0 && <div className="px-2 py-3 text-muted-foreground text-sm">No apps yet.</div>}
          {apps.map((app, i) => (
            <MenuItem
              key={app._id}
              onClick={() => {
                setSelectedApp(app);
                if (isMobile) setOpenMobile(false);
                toastManager.add({ title: `Switched to ${app.app_name}`, type: 'success', timeout: 2000 });
              }}
            >
              <AppIcon name={app.app_name} icon={app.icon} size="xs" />
              <span className="truncate">{app.app_name}</span>
              {selectedApp?._id === app._id ? <Check className="ms-auto size-4" /> : i < 9 && <MenuShortcut>⌥{i + 1}</MenuShortcut>}
            </MenuItem>
          ))}
        </MenuGroup>
        <MenuSeparator />
        {selectedApp && (
          <>
            <MenuItem onClick={() => openAppIconDialog(selectedApp)}><Palette /> Change app icon</MenuItem>
            <MenuItem onClick={() => navigate(`/apps/${selectedApp._id}/settings`)}><Settings /> App settings</MenuItem>
          </>
        )}
        <MenuItem onClick={() => navigate('/apps')}><Boxes /> All apps</MenuItem>
        <MenuItem onClick={() => navigate('/apps?new=1')}><Plus /> New app</MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** Bottom of the sidebar: who is signed in, other accounts on this browser, and signing out. */
function AccountSwitcher() {
  const user = useAuthStore((s) => s.user);
  const accounts = useAccountStore((s) => s.accounts);
  const navigate = useNavigate();
  const { isMobile } = useSidebar();
  if (!user) return null;
  const others = accounts.filter((a) => a.id !== user._id);
  const name = user.name || user.email;

  return (
    <Menu>
      <MenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />} aria-label="Account">
        <Avatar name={name} src={user.profile_image_base64} />
        <span className="grid flex-1 text-start leading-tight">
          <span className="truncate font-medium text-foreground text-sm">{user.name || 'Your account'}</span>
          <span className="truncate text-muted-foreground text-xs">{user.email}</span>
        </span>
        <ChevronsUpDown className="ms-auto size-4 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="end" side={isMobile ? 'top' : 'right'} className="w-72">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar name={name} src={user.profile_image_base64} size="size-9" />
          <div className="min-w-0">
            <div className="truncate font-medium text-sm">{user.name || user.email}</div>
            <div className="truncate text-muted-foreground text-xs">{user.email}</div>
          </div>
          <span className="ms-auto rounded-md bg-success/10 px-1.5 py-0.5 font-medium text-[11px] text-success-foreground">Active</span>
        </div>
        {others.length > 0 && (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Switch account</MenuGroupLabel>
              {others.map((a) => (
                <MenuItem
                  key={a.id}
                  onClick={async () => {
                    const r = await switchAccount(a);
                    if (r === 'expired') {
                      toastManager.add({ title: `${a.email} was signed out`, description: 'Sign in again to switch to it.', type: 'warning' });
                      navigate(`/login?add=1&email=${encodeURIComponent(a.email)}`);
                    }
                  }}
                >
                  <Avatar name={a.name || a.email} src={a.avatar} size="size-5" />
                  <span className="truncate">{a.name || a.email}</span>
                  <RefreshCw className="ms-auto size-3.5 opacity-60" />
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        )}
        <MenuItem onClick={() => navigate('/login?add=1')}><UserPlus /> Add another account</MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => navigate('/profile')}><UserCircle /> Profile</MenuItem>
        <MenuItem onClick={() => navigate('/settings')}><Settings /> Settings and plan</MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => void signOutCurrent()}><LogOut /> Sign out{others.length ? ' of this account' : ''}</MenuItem>
        {others.length > 0 && <MenuItem onClick={signOutAll}><LogOut /> Sign out of all accounts</MenuItem>}
      </MenuPopup>
    </Menu>
  );
}

export function AppSidebar() {
  const user = useAuthStore((s) => s.user);
  const { isPro } = usePlan();
  const { pathname } = useLocation();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 pt-3">
        <NavLink to="/dashboard" className="flex h-8 items-center px-2" aria-label="Kor Send home">
          {collapsed ? <KornektMorph cycle={LOGO_CYCLE} duration={LOGO_MORPH_MS} /> : <Logo animated withByline />}
        </NavLink>
        <SidebarMenu><SidebarMenuItem><AppSwitcher /></SidebarMenuItem></SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {NAV.map((group) => {
          const items = group.items.filter((i) => !i.admin || user?.role === 'superadmin');
          if (items.length === 0) return null;
          return (
            <SidebarGroup key={group.label} className="py-1">
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarMenu>
                {items.map((item) => {
                  const active = pathname === item.to || (item.to !== '/admin' && pathname.startsWith(item.to + '/'));
                  const locked = item.pro && !isPro;
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={item.label}
                        render={<NavLink to={item.to} onClick={() => isMobile && setOpenMobile(false)} />}
                      >
                        <item.icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {locked ? (
                        <SidebarMenuBadge className="gap-1 rounded-md bg-kor-gradient px-1.5 text-[10px] text-white"><Lock className="size-2.5" />Pro</SidebarMenuBadge>
                      ) : item.badge ? (
                        <SidebarMenuBadge className="rounded-md border px-1.5 font-mono text-[10px] text-muted-foreground">{item.badge}</SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu><SidebarMenuItem><AccountSwitcher /></SidebarMenuItem></SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
