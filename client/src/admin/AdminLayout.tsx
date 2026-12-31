import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  TrendingUp,
  BellRing,
  Flag,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  PackageCheck,
  ScrollText,
  Search,
  Server,
  ShieldCheck,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { adminGet } from './adminApi';
import { useAdminAuth } from './AdminAuthContext';
import { useDebounced } from './hooks';
import { ROLE_LABELS, label } from './labels';
import { AccountPage } from './pages/AccountPage';
import { cx, Skeleton } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  permission: string;
  end?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const CHIKOJA_NAV: NavGroup[] = [
  {
    title: 'نمای کلی چی‌کجا',
    items: [
      { to: '/admin', label: 'داشبورد', icon: LayoutDashboard, permission: 'dashboard.view', end: true },
      { to: '/admin/analytics', label: 'تحلیل و گزارش', icon: TrendingUp, permission: 'analytics.view' },
    ],
  },
  {
    title: 'اشیای گمشده و کاربران',
    items: [
      { to: '/admin/users', label: 'کاربران', icon: Users, permission: 'users.view' },
      { to: '/admin/items', label: 'آگهی‌های پیدا‌شده', icon: Package, permission: 'items.view' },
      { to: '/admin/alerts', label: 'هشدارهای گمشده', icon: BellRing, permission: 'alerts.view' },
      { to: '/admin/reports', label: 'گزارش‌های تخلف', icon: Flag, permission: 'reports.view' },
    ],
  },
  {
    title: 'مالکیت و تحویل',
    items: [
      { to: '/admin/claims', label: 'احراز مالکیت', icon: ShieldCheck, permission: 'claims.view' },
      { to: '/admin/deliveries', label: 'تحویل‌ها', icon: Truck, permission: 'deliveries.view' },
    ],
  },
  {
    title: 'ارتباطات چی‌کجا',
    items: [
      { to: '/admin/notifications', label: 'اعلان‌ها و پیامک چی‌کجا', icon: Activity, permission: 'notifications.view' },
    ],
  },
];

const RAHBAR_NAV: NavGroup[] = [
  {
    title: 'مدیریت ره‌بار (باربری)',
    items: [
      { to: '/admin/rahbar', label: 'شرکت‌ها و کیف‌پول', icon: Building2, permission: 'operators.manage', end: true },
      { to: '/admin/rahbar/shipments', label: 'محموله‌های باربری', icon: PackageCheck, permission: 'operators.manage' },
      { to: '/admin/rahbar/sms', label: 'پیامک‌های ره‌بار', icon: MessageSquareText, permission: 'operators.manage' },
    ],
  },
];

const SHARED_SYSTEM_NAV: NavGroup = {
  title: 'تنظیمات مشترک سامانه',
  items: [
    { to: '/admin/audit', label: 'گزارش فعالیت‌ها', icon: ScrollText, permission: 'audit.view' },
    { to: '/admin/operators', label: 'مدیران و دسترسی‌ها', icon: UserCog, permission: 'operators.manage' },
    { to: '/admin/system', label: 'وضعیت سامانه', icon: Server, permission: 'system.view' },
  ],
};

interface SearchHit {
  kind: string;
  id: string;
  title: string;
  subtitle: string;
  link: string;
}

const GlobalSearch: React.FC = () => {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const debounced = useDebounced(q, 300);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounced.trim().length < 2) {
      setHits([]);
      return;
    }
    let live = true;
    setBusy(true);
    adminGet<{ hits: SearchHit[] }>('/search', { q: debounced.trim() })
      .then((r) => live && setHits(r.hits))
      .catch(() => live && setHits([]))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [debounced]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="w-4 h-4 text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="جست‌وجو در چی‌کجا: کاربر، آگهی، شناسه…"
        aria-label="جست‌وجوی سراسری"
        className="w-full rounded-xl border border-neutral-300 bg-white ps-9 pe-3 py-2 text-sm focus:outline-none focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FACC15]/60"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute z-50 mt-2 w-full bg-white rounded-xl border border-neutral-200 shadow-lg max-h-80 overflow-y-auto">
          {busy ? (
            <div className="p-3 space-y-2">
              <Skeleton className="h-6" />
              <Skeleton className="h-6" />
            </div>
          ) : hits.length === 0 ? (
            <p className="p-4 text-sm text-neutral-500">نتیجه‌ای در بخش‌های مجاز شما پیدا نشد.</p>
          ) : (
            <ul>
              {hits.map((h) => (
                <li key={`${h.kind}-${h.id}`}>
                  <button
                    type="button"
                    className="w-full text-start px-4 py-2.5 hover:bg-[#FEF9E7] border-b border-neutral-100 last:border-0"
                    onClick={() => {
                      setOpen(false);
                      setQ('');
                      nav(h.link);
                    }}
                  >
                    <div className="text-sm font-bold text-neutral-900 truncate">{h.title}</div>
                    <div className="text-[11px] text-neutral-500">{h.subtitle}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export const AdminLayout: React.FC = () => {
  const { admin, can, logout } = useAdminAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();

  const canManageRahbar = can('operators.manage');
  const isRahbarRoute = loc.pathname.startsWith('/admin/rahbar');
  const [workspace, setWorkspace] = useState<'chikoja' | 'rahbar'>(isRahbarRoute ? 'rahbar' : 'chikoja');

  useEffect(() => {
    setMenuOpen(false);
    if (loc.pathname.startsWith('/admin/rahbar')) {
      setWorkspace('rahbar');
    } else if (
      loc.pathname === '/admin' ||
      loc.pathname.startsWith('/admin/analytics') ||
      loc.pathname.startsWith('/admin/users') ||
      loc.pathname.startsWith('/admin/items') ||
      loc.pathname.startsWith('/admin/alerts') ||
      loc.pathname.startsWith('/admin/reports') ||
      loc.pathname.startsWith('/admin/claims') ||
      loc.pathname.startsWith('/admin/deliveries') ||
      loc.pathname.startsWith('/admin/notifications')
    ) {
      setWorkspace('chikoja');
    }
  }, [loc.pathname]);

  if (!admin) return null;
  // مدیری که باید رمز را عوض کند تا آن زمان فقط همین صفحه را می‌بیند
  if (admin.mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#f7f7f5] p-4 flex items-start justify-center">
        <div className="w-full max-w-lg mt-10">
          <AccountPage forced />
        </div>
      </div>
    );
  }

  const isRahbarMode = workspace === 'rahbar' && canManageRahbar;

  const activeGroups = isRahbarMode
    ? RAHBAR_NAV
    : [...CHIKOJA_NAV, SHARED_SYSTEM_NAV];

  const switchWorkspace = (target: 'chikoja' | 'rahbar') => {
    setWorkspace(target);
    if (target === 'rahbar') {
      nav('/admin/rahbar');
    } else {
      nav('/admin');
    }
  };

  const sidebar = (
    <nav aria-label="منوی مدیریت" className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-4 pt-5 pb-3 flex items-center gap-2.5">
        {isRahbarMode ? (
          <span className="w-9 h-9 rounded-xl bg-emerald-500 text-white font-black grid place-items-center shadow-sm">
            <Truck className="w-5 h-5" />
          </span>
        ) : (
          <span className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#0A0A0A] font-black grid place-items-center text-lg shadow-sm">
            چ
          </span>
        )}
        <div className="min-w-0">
          <div className="text-white font-black leading-tight truncate">
            {isRahbarMode ? 'ره‌بار' : 'چی‌کجا'}
          </div>
          <div className="text-[11px] text-neutral-400 truncate">
            {isRahbarMode ? 'پنل مدیریت باربری' : 'پنل مدیریت اشیای گمشده'}
          </div>
        </div>
      </div>

      {/* Workspace Switcher (ChikojA vs Rahbar) */}
      {canManageRahbar && (
        <div className="px-3 pb-4">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
            <button
              type="button"
              onClick={() => switchWorkspace('chikoja')}
              className={cx(
                'flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-extrabold transition-all',
                !isRahbarMode
                  ? 'bg-[#FACC15] text-[#0A0A0A] shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/5'
              )}
            >
              <span className="w-2 h-2 rounded-full bg-current opacity-80" />
              چی‌کجا
            </button>
            <button
              type="button"
              onClick={() => switchWorkspace('rahbar')}
              className={cx(
                'flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-extrabold transition-all',
                isRahbarMode
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/5'
              )}
            >
              <span className="w-2 h-2 rounded-full bg-current opacity-80" />
              ره‌بار
            </button>
          </div>
        </div>
      )}

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        {activeGroups.map((group) => {
          const items = group.items.filter((i) => can(i.permission));
          if (items.length === 0) return null;
          const isShared = group.title === SHARED_SYSTEM_NAV.title;
          return (
            <div key={group.title} className={isShared ? 'pt-3 border-t border-white/10' : undefined}>
              <div className="px-3 text-[10px] font-bold text-neutral-500 mb-1.5">{group.title}</div>
              <ul className="space-y-0.5">
                {items.map((i) => (
                  <li key={i.to}>
                    <NavLink
                      to={i.to}
                      end={i.end}
                      className={({ isActive }) =>
                        cx(
                          'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors',
                          isActive
                            ? isRahbarMode && !isShared
                              ? 'bg-emerald-500 text-white shadow-sm'
                              : 'bg-[#FACC15] text-[#0A0A0A] shadow-sm'
                            : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                        )
                      }
                    >
                      <i.icon className="w-[18px] h-[18px] shrink-0" aria-hidden />
                      {i.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Footer Links */}
      <div className="p-3 border-t border-white/10 space-y-1">
        {isRahbarMode && (
          <Link
            to="/tracking"
            className="block text-center text-xs text-neutral-300 hover:text-white bg-white/[0.06] hover:bg-white/10 rounded-lg py-1.5 font-semibold transition-colors"
          >
            مشاهده صفحه عمومی «بارم کجاست؟»
          </Link>
        )}
        <Link to="/" className="block text-center text-xs text-neutral-400 hover:text-white py-1.5">
          بازگشت به سایت اصلی
        </Link>
      </div>
    </nav>
  );

  return (
    <div className={cx('min-h-screen bg-[#f7f7f5] flex', isRahbarMode && 'rahbar-workspace')}>
      {/* منوی ثابت دسکتاپ (سمت راست در RTL) */}
      <aside className="hidden lg:block w-64 shrink-0 bg-[#0A0A0A] sticky top-0 h-screen">
        {sidebar}
      </aside>

      {/* منوی موبایل */}
      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-[55]">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[85%] bg-[#0A0A0A]">
            <button type="button" onClick={() => setMenuOpen(false)} className="absolute top-4 left-3 text-white p-1.5" aria-label="بستن منو">
              <X className="w-5 h-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-neutral-200 px-3 sm:px-6 py-3 flex items-center gap-3">
          <button type="button" className="lg:hidden p-2 rounded-lg hover:bg-neutral-100" onClick={() => setMenuOpen(true)} aria-label="باز کردن منو">
            <Menu className="w-5 h-5" />
          </button>

          {/* Active Workspace Pill */}
          {canManageRahbar && (
            <div
              className={cx(
                'hidden md:inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-extrabold border shrink-0',
                isRahbarMode
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-[#FEF9E7] text-neutral-900 border-[#FACC15]/70'
              )}
            >
              <span className={cx('w-2 h-2 rounded-full', isRahbarMode ? 'bg-emerald-500' : 'bg-[#EAB308]')} />
              {isRahbarMode ? 'سامانه ره‌بار (باربری)' : 'سامانه چی‌کجا (اشیای گمشده)'}
            </div>
          )}

          {!isRahbarMode && <GlobalSearch />}

          <div className="ms-auto flex items-center gap-2">
            <div className="hidden sm:block text-end leading-tight">
              <div className="text-sm font-extrabold text-neutral-900">{admin.displayName}</div>
              <div className="text-[11px] text-neutral-500">{label(ROLE_LABELS, admin.role)}</div>
            </div>
            <Link to="/admin/account" className="p-2 rounded-lg hover:bg-neutral-100" aria-label="حساب من و نشست‌ها" title="حساب من">
              <KeyRound className="w-5 h-5" />
            </Link>
            <button type="button" onClick={() => void logout()} className="p-2 rounded-lg hover:bg-neutral-100 text-red-600" aria-label="خروج" title="خروج">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-6 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
