/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Binary,
  Braces,
  Clock,
  GitCompareArrows,
  KeyRound,
  Menu,
  Moon,
  Palette,
  Regex,
  Search,
  ShieldCheck,
  Star,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useShieldAdmin } from './hooks/useShieldAdmin';
import { TOOLS, TOOL_CATEGORIES, type ToolId } from './types/tools';
import { ShieldDashboardPage } from './pages/ShieldDashboardPage';
import { UsersManagementPage } from './pages/UsersManagementPage';
import { RegisterGatePage } from './pages/RegisterGatePage';
import { EarnPortalPage } from './pages/EarnPortalPage';
import { JsonTool } from './tools/JsonTool';
import { DiffTool } from './tools/DiffTool';
import { JwtTool } from './tools/JwtTool';
import { EncodeTool } from './tools/EncodeTool';
import { SecurityTool } from './tools/SecurityTool';
import { RegexTool } from './tools/RegexTool';
import { TimestampTool } from './tools/TimestampTool';
import { ColorTool } from './tools/ColorTool';

type DashboardView = 'dashboard' | 'users' | ToolId;

const TOOL_ICONS: Record<ToolId, ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  json: Braces,
  diff: GitCompareArrows,
  jwt: KeyRound,
  encode: Binary,
  security: ShieldCheck,
  regex: Regex,
  timestamp: Clock,
  color: Palette,
};

function renderActiveTool(id: ToolId) {
  switch (id) {
    case 'json':
      return <JsonTool />;
    case 'diff':
      return <DiffTool />;
    case 'jwt':
      return <JwtTool />;
    case 'encode':
      return <EncodeTool />;
    case 'security':
      return <SecurityTool />;
    case 'regex':
      return <RegexTool />;
    case 'timestamp':
      return <TimestampTool />;
    case 'color':
      return <ColorTool />;
  }
}

type ExternalRoute = 'none' | 'register' | 'earn';

function getExternalRoute(): ExternalRoute {
  if (typeof window === 'undefined') return 'none';
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (pathname === '/register' || pathname === '/signup') return 'register';
  if (pathname === '/earn' || pathname === '/portal' || pathname === '/home-earn') return 'earn';
  const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  if (hash === 'register' || hash === 'signup') return 'register';
  if (hash === 'earn' || hash === 'portal' || hash === 'home-earn') return 'earn';
  const params = new URLSearchParams(window.location.search);
  const page = (params.get('page') || '').toLowerCase();
  if (page === 'register' || page === 'signup') return 'register';
  if (page === 'earn' || page === 'portal' || page === 'home-earn') return 'earn';
  return 'none';
}

function getInitialDashboardView(): DashboardView {
  if (typeof window === 'undefined') return 'dashboard';
  const pathname = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const page = (params.get('page') || hash || pathname).toLowerCase();
  if (page === 'users') return 'users';
  if (page === 'dashboard') return 'dashboard';
  if (TOOLS.some((t) => t.id === page)) return page as ToolId;
  return 'dashboard';
}

interface AdminShellProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

function AdminShell({ theme, onToggleTheme }: AdminShellProps) {
  const [activeView, setActiveView] = useState<DashboardView>(getInitialDashboardView);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [favorites, setFavorites] = useLocalStorage<ToolId[]>('devworkshop-favorites', ['json', 'regex']);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const shield = useShieldAdmin(adminToken, setAdminToken);

  useEffect(() => {
    const syncView = () => {
      setActiveView(getInitialDashboardView());
    };
    window.addEventListener('hashchange', syncView);
    window.addEventListener('popstate', syncView);
    return () => {
      window.removeEventListener('hashchange', syncView);
      window.removeEventListener('popstate', syncView);
    };
  }, []);

  const navigateTo = (view: DashboardView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    try {
      window.history.pushState(null, '', `/#/${view}`);
    } catch {
      try {
        window.location.hash = `#/${view}`;
      } catch {
        // Ignore history/hash restrictions
      }
    }
  };

  const isToolView = activeView !== 'dashboard' && activeView !== 'users';
  const activeTool = useMemo(
    () => (isToolView ? TOOLS.find((t) => t.id === activeView) ?? TOOLS[0] : null),
    [activeView, isToolView]
  );

  const activeCategory = useMemo(
    () => (activeTool ? TOOL_CATEGORIES.find((c) => c.id === activeTool.category) : null),
    [activeTool]
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return TOOLS;
    return TOOLS.filter(
      (tool) =>
        tool.title.toLowerCase().includes(q) ||
        tool.shortTitle.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const favoriteTools = useMemo(
    () => filteredTools.filter((t) => favorites.includes(t.id)),
    [filteredTools, favorites]
  );

  const toggleFavorite = (id: ToolId) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800">
      {/* Brand */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          ورشة المطور
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="إغلاق القائمة"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Search */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن أداة..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-500 border border-transparent focus:border-blue-500/50 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            aria-label="بحث في الأدوات"
          />
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto code-scroll p-3 space-y-5" aria-label="قائمة الصفحات والأدوات">
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            كشف البروكسي والحماية
          </div>
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'dashboard'
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">لوحة المراقبة</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('users')}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'users'
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">المستخدمين</span>
          </button>
        </div>

        {favoriteTools.length > 0 && !searchQuery.trim() && (
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              المفضلة
            </div>
            {favoriteTools.map((tool) => {
              const Icon = TOOL_ICONS[tool.id];
              const isActive = activeView === tool.id;
              return (
                <button
                  key={`fav-${tool.id}`}
                  type="button"
                  onClick={() => navigateTo(tool.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                  <span className="truncate">{tool.shortTitle}</span>
                </button>
              );
            })}
          </div>
        )}

        {TOOL_CATEGORIES.map((category) => {
          const items = filteredTools.filter((t) => t.category === category.id);
          if (items.length === 0) return null;
          return (
            <div key={category.id} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {category.label}
              </div>
              {items.map((tool) => {
                const Icon = TOOL_ICONS[tool.id];
                const isActive = activeView === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => navigateTo(tool.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                    <span className="truncate">{tool.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          );
        })}

        {filteredTools.length === 0 && (
          <div className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد أدوات تطابق «{searchQuery}»
          </div>
        )}
      </nav>

      {/* Quiet Footer */}
      <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        نظام الحماية · {TOOLS.length} أدوات برمجية
      </div>
    </div>
  );

  const isFavorite = activeTool ? favorites.includes(activeTool.id) : false;

  const headerSection =
    activeView === 'dashboard' || activeView === 'users'
      ? 'كشف البروكسي والحماية'
      : activeCategory?.label || '';

  const headerCurrent =
    activeView === 'dashboard'
      ? 'لوحة المراقبة'
      : activeView === 'users'
        ? 'المستخدمين'
        : activeTool?.shortTitle || '';

  const pageTitle =
    activeView === 'dashboard'
      ? 'لوحة مراقبة البروكسي والاتصالات'
      : activeView === 'users'
        ? 'إدارة المستخدمين'
        : activeTool?.title || '';

  const pageDescription =
    activeView === 'dashboard'
      ? 'متابعة فورية لمحاولات التسجيل، ونتائج فحوصات الشبكة (WSS/TCP، TLS RTT، HTTP/3، WebRTC، وترويسات البروكسي)، وضبط رابط التحويل وعتبات الحظر.'
      : activeView === 'users'
        ? 'عرض المستخدمين المسجلين والمحاولات الواردة من صفحة التسجيل المستقلة، مع حالة كل حساب وملخص القياسات وإجراءات الإدارة.'
        : activeTool?.description || '';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[270px] max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -mr-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 whitespace-nowrap">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                {headerSection}
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {headerCurrent}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTool && (
              <button
                type="button"
                onClick={() => toggleFavorite(activeTool.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-pressed={isFavorite}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{isFavorite ? 'في المفضلة' : 'إضافة للمفضلة'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={theme === 'dark' ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">فاتح</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">داكن</span>
                </>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto space-y-6">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {pageTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {pageDescription}
            </p>
          </div>

          {activeView === 'dashboard' ? (
            <ShieldDashboardPage shield={shield} onOpenUsers={() => navigateTo('users')} />
          ) : activeView === 'users' ? (
            <UsersManagementPage shield={shield} />
          ) : (
            renderActiveTool(activeView)
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useLocalStorage<'dark' | 'light'>('devworkshop-theme', 'dark');
  const [externalRoute, setExternalRoute] = useState<ExternalRoute>(getExternalRoute);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const onRouteChange = () => {
      setExternalRoute(getExternalRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Completely isolated external pages — zero dashboard shell, links, or admin API calls
  if (externalRoute === 'register') {
    return <RegisterGatePage theme={theme} onToggleTheme={toggleTheme} />;
  }

  if (externalRoute === 'earn') {
    return <EarnPortalPage />;
  }

  return <AdminShell theme={theme} onToggleTheme={toggleTheme} />;
}
