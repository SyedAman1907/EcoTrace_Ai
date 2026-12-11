import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Leaf,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { AppLanguage, useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../services/api';
import { Button } from '../components/ui/Primitives';

export interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function DashboardLayout({
  title,
  navItems,
  children,
}: {
  title: string;
  navItems: NavItem[];
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const { lang, setLang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { connected } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData, refetch: refetchNotifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      return res.data.data as {
        notifications: Array<{ id: string; title: string; message: string; isRead: boolean; createdAt: string }>;
        unreadCount: number;
      };
    },
    enabled: Boolean(user),
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const markAllRead = async () => {
    await api.patch('/notifications/read-all');
    refetchNotifs();
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#22C55E] focus:text-white focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-border bg-[#142D23] text-[#F6F8F4] dark:bg-[#0b120e] transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <Link to="/" className="flex items-center gap-2.5 font-bold text-lg">
            <div className="p-1.5 rounded-lg bg-[#22C55E] text-white">
              <Leaf className="w-5 h-5" />
            </div>
            {!collapsed && <span>EcoTrace AI</span>}
          </Link>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg hover:bg-white/10"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#22C55E] text-white dark:bg-[#A3E635] dark:text-[#101814]'
                    : 'text-[#E6F0E9]/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-red-300 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-64 bg-[#142D23] text-[#F6F8F4] p-4 flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <span className="font-bold text-lg flex items-center gap-2">
                <Leaf className="w-5 h-5 text-[#22C55E]" /> EcoTrace AI
              </span>
              <button onClick={() => setMobileOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                      active ? 'bg-[#22C55E] text-white' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <Button variant="destructive" onClick={handleLogout} className="mt-4">
              <LogOut className="w-4 h-4" /> Logout
            </Button>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-border bg-card/80 backdrop-blur px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg hover:bg-muted"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">{title}</h1>
              <p className="text-xs text-muted-foreground hidden sm:block">
                {user?.fullName} • {user?.role.replace(/_/g, ' ')}
                {connected && (
                  <span className="ml-2 inline-flex items-center gap-1 text-[#22C55E]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" /> Live
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 relative">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLanguage)}
              aria-label="Select language"
              className="h-9 rounded-xl border border-border bg-background px-2 text-xs font-medium"
            >
              <option value="en">EN</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिंदी</option>
            </select>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {(notifData?.unreadCount || 0) > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#22C55E] text-white text-[10px] flex items-center justify-center">
                  {notifData?.unreadCount}
                </span>
              )}
            </Button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 rounded-2xl border border-border bg-card shadow-xl p-3 z-50 space-y-2">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="font-semibold text-sm">Notifications</span>
                  <button
                    onClick={markAllRead}
                    className="text-xs text-[#22C55E] hover:underline"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-2">
                  {notifData?.notifications.length ? (
                    notifData.notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`p-2.5 rounded-xl text-xs ${
                          n.isRead ? 'bg-muted/40' : 'bg-[#22C55E]/10 border border-[#22C55E]/30'
                        }`}
                      >
                        <p className="font-semibold">{n.title}</p>
                        <p className="text-muted-foreground mt-0.5">{n.message}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No notifications yet.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main id="dashboard-main" className="flex-1 p-4 sm:p-6 pb-20 md:pb-6 max-w-7xl w-full mx-auto">{children}</main>

        {/* Mobile Bottom Navigation */}
        {navItems.length > 2 && (
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur flex items-center justify-around h-16 px-2">
            {navItems.slice(0, 5).map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium px-2 py-1 rounded-lg ${
                    active ? 'text-[#22C55E] font-bold' : 'text-muted-foreground'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="truncate max-w-[60px]">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
