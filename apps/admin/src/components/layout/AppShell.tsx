import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BUSINESS_TYPES,
  RESTAURANT_SIZES,
  canAccessPortalMode,
  isAdminNavPathVisible,
  isErpNavPathAllowed,
  isQsrPortalOrg,
  type BusinessType,
  type PortalMode,
  type RestaurantSize,
} from '@cullinos/shared';
import {
  BrandWordmark,
  CommandPalette,
  NavSection,
  ThemeToggle,
  type CommandPaletteItem,
  type NavSectionDef,
} from '@cullinos/ui';
import { CalendarDays, LogOut, Menu, Search } from 'lucide-react';
import { organizationsApi } from '@/lib/api';
import { isJobNavVisible } from '@/lib/navAccess';
import { useSelectedOutletTables } from '@/lib/outlet-tables';
import { useOpenOrders } from '@/lib/useShellAlerts';
import { useOrderLiveUpdates } from '@/lib/useOrderLiveUpdates';
import { useAuthStore } from '@/stores/auth';
import { ImpersonationBanner } from '@/components/auth/ImpersonationBanner';
import { LanguageSelect, useOrgDefaultLanguage } from '@/components/LanguageSelect';
import { NotificationsBell } from './NotificationsBell';
import { OutletSelector } from './OutletSelector';
import { PortalModeSwitch } from './PortalModeSwitch';
import { UpgradeCard } from './UpgradeCard';
import { NavIcon, iconForPath } from './navIcons';
import { UserAvatar, UserMenu } from './UserMenu';
import { AiGuideWidget } from '@/components/ai-guide/AiGuideWidget';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function TodayChip() {
  const label = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <span className="hidden h-9 items-center gap-2 rounded-lg border border-line-subtle px-3 text-sm text-text-secondary xl:inline-flex">
      <CalendarDays size={16} className="text-text-muted" aria-hidden="true" />
      {label}
    </span>
  );
}

const navSections: NavSectionDef[] = [
  {
    id: 'today',
    label: 'Today',
    items: [{ to: '/', label: 'Dashboard', end: true }],
  },
  {
    id: 'service',
    label: 'Service',
    items: [
      { to: '/orders', label: 'Orders' },
      { to: '/tables', label: 'Tables' },
      { to: '/reservations', label: 'Reservations' },
    ],
  },
  {
    id: 'menu',
    label: 'Menu',
    items: [{ to: '/menu', label: 'Menu' }],
  },
  {
    id: 'team',
    label: 'Team',
    items: [{ to: '/staff', label: 'Staff' }],
  },
  {
    id: 'money',
    label: 'Money',
    items: [
      { to: '/reports', label: 'Reports' },
      { to: '/activity-log', label: 'Activity log' },
    ],
  },
  {
    id: 'more',
    label: 'More',
    items: [
      { to: '/displays', label: 'Kitchen screen' },
      { to: '/stations', label: 'Kitchen stations' },
      { to: '/kiosk', label: 'Self-order screen' },
      { to: '/delivery', label: 'Delivery' },
      { to: '/customers', label: 'Customers' },
      { to: '/inventory', label: 'Inventory' },
      { to: '/settings', label: 'Settings' },
      { to: '/billing', label: 'Billing' },
      { to: '/onboarding', label: 'Setup' },
      { to: '/loyalty', label: 'Loyalty' },
      { to: '/recipes', label: 'Recipes' },
      { to: '/purchasing', label: 'Purchasing' },
      { to: '/suppliers', label: 'Suppliers' },
      { to: '/production', label: 'Production' },
      { to: '/central-kitchen', label: 'Central kitchen' },
      { to: '/brands', label: 'Brands' },
      { to: '/hospitality/guests', label: 'Guests' },
      { to: '/hospitality/rooms', label: 'Rooms' },
      { to: '/events', label: 'Events' },
      { to: '/banquets', label: 'Banquets' },
      { to: '/marketplace', label: 'App listing' },
      { to: '/coupons', label: 'Coupons & offers' },
      { to: '/guest-banners', label: 'Banners' },
      { to: '/sms-campaigns', label: 'SMS campaigns (paid)' },
      { to: '/aggregators', label: 'Swiggy & Zomato' },
      { to: '/support', label: 'Support' },
    ],
  },
];

const SECTION_LABEL_KEYS: Record<string, string> = {
  today: 'nav.sections.today',
  service: 'nav.sections.service',
  menu: 'nav.sections.menu',
  team: 'nav.sections.team',
  money: 'nav.sections.money',
  more: 'nav.sections.more',
};

const NAV_LABEL_KEYS: Record<string, string> = {
  '/': 'nav.items.dashboard',
  '/orders': 'nav.items.orders',
  '/tables': 'nav.items.tables',
  '/reservations': 'nav.items.reservations',
  '/displays': 'nav.items.displays',
  '/stations': 'nav.items.stations',
  '/kiosk': 'nav.items.kiosk',
  '/delivery': 'nav.items.delivery',
  '/aggregators': 'nav.items.aggregators',
  '/menu': 'nav.items.menu',
  '/inventory': 'nav.items.inventory',
  '/recipes': 'nav.items.recipes',
  '/purchasing': 'nav.items.purchasing',
  '/suppliers': 'nav.items.suppliers',
  '/production': 'nav.items.production',
  '/central-kitchen': 'nav.items.centralKitchen',
  '/brands': 'nav.items.brands',
  '/customers': 'nav.items.customers',
  '/loyalty': 'nav.items.loyalty',
  '/hospitality/guests': 'nav.items.guests',
  '/hospitality/rooms': 'nav.items.rooms',
  '/events': 'nav.items.events',
  '/banquets': 'nav.items.banquets',
  '/marketplace': 'nav.items.appListing',
  '/coupons': 'nav.items.coupons',
  '/guest-banners': 'nav.items.banners',
  '/sms-campaigns': 'nav.items.smsCampaigns',
  '/staff': 'nav.items.staff',
  '/reports': 'nav.items.reports',
  '/activity-log': 'nav.items.activityLog',
  '/onboarding': 'nav.items.setup',
  '/settings': 'nav.items.settings',
  '/billing': 'nav.items.billing',
};

function translateSections(t: TFunction, sections: NavSectionDef[]): NavSectionDef[] {
  return sections.map((section) => {
    const sectionKey = SECTION_LABEL_KEYS[section.id];
    return {
      ...section,
      label: sectionKey ? t(sectionKey) : section.label,
      items: section.items.map((item) => {
        const itemKey = NAV_LABEL_KEYS[item.to];
        return itemKey ? { ...item, label: t(itemKey) } : item;
      }),
    };
  });
}

interface AppShellProps {
  compact?: boolean;
  children?: React.ReactNode;
}

function parseRestaurantSize(value: string | null | undefined): RestaurantSize | null {
  if (!value) return null;
  return (RESTAURANT_SIZES as readonly string[]).includes(value) ? (value as RestaurantSize) : null;
}

function parseBusinessType(value: string | null | undefined): BusinessType | null {
  if (!value) return null;
  return (BUSINESS_TYPES as readonly string[]).includes(value) ? (value as BusinessType) : null;
}

function SidebarNav({
  onNavigate,
  collapsedSections,
  onToggleSection,
}: {
  onNavigate?: () => void;
  collapsedSections: Record<string, boolean>;
  onToggleSection: (id: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const permissions = useAuthStore((s) => s.permissions);
  const logout = useAuthStore((s) => s.logout);

  const { data: org } = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: organizationsApi.current,
  });

  const businessType = parseBusinessType(org?.businessType);
  const restaurantSize = parseRestaurantSize(org?.restaurantSize);
  const { tablesEnabled } = useSelectedOutletTables();

  const visibleSections = useMemo(() => {
    return translateSections(t, navSections)
      .map((section) => ({
        ...section,
        items: section.items
          .filter((item) =>
            isAdminNavPathVisible(businessType, item.to, restaurantSize, org?.enabledModules, {
              tablesEnabled,
            }),
          )
          .filter((item) => isErpNavPathAllowed(permissions, item.to))
          .filter((item) => isJobNavVisible(permissions, item.to))
          .filter((item) => item.to !== '/onboarding' || org?.setupCompleted !== true),
      }))
      .filter((section) => section.items.length > 0);
  }, [
    t,
    businessType,
    restaurantSize,
    org?.enabledModules,
    org?.setupCompleted,
    permissions,
    tablesEnabled,
  ]);

  const openOrders = useOpenOrders();
  const canSeeBilling = isErpNavPathAllowed(permissions, '/billing');

  function handleLogout() {
    logout();
    navigate('/login');
    onNavigate?.();
  }

  return (
    <>
      <div className="px-5 pb-4 pt-5">
        <BrandWordmark size="sm" />
        <p className="mt-1 text-xs font-medium text-text-muted">
          {isQsrPortalOrg(businessType) ? t('shell.qsrPortal') : t('shell.admin')}
        </p>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col space-y-1 overflow-y-auto px-3 pb-3">
        {visibleSections.map((section) => {
          const open = !collapsedSections[section.id];
          return (
            <NavSection
              key={section.id}
              label={section.label}
              collapsible
              open={open}
              onToggle={() => onToggleSection(section.id)}
            >
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `group relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 ${
                      isActive
                        ? 'bg-brand-primary/12 font-semibold text-brand-primary'
                        : 'text-text-secondary hover:bg-hover hover:text-text-primary'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand-primary transition-all duration-200 ${
                          isActive ? 'opacity-100' : 'scale-y-0 opacity-0'
                        }`}
                      />
                      <span
                        className={`transition-colors ${isActive ? 'text-brand-primary' : 'text-text-muted group-hover:text-text-primary'}`}
                      >
                        <NavIcon name={iconForPath(item.to)} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.to === '/orders' && openOrders.total > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-status-error px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                          {openOrders.total > 99 ? '99+' : openOrders.total}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              ))}
            </NavSection>
          );
        })}
        {/* Inside the scroll area so it never cuts off the last nav section on short screens. */}
        {canSeeBilling ? (
          <div className="mt-auto pt-3">
            <UpgradeCard org={org} onNavigate={onNavigate} />
          </div>
        ) : null}
      </nav>

      <div className="border-t border-line-subtle p-4">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover"
        >
          <UserAvatar
            name={[user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || ''}
            avatarUrl={user?.avatarUrl}
            size={36}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {user?.firstName} {user?.lastName}
            </span>
            <span className="block truncate text-xs text-text-muted">{user?.email}</span>
          </span>
        </NavLink>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
          >
            <LogOut size={15} aria-hidden="true" />
            {t('common.signOut')}
          </button>
          <LanguageSelect />
        </div>
      </div>
    </>
  );
}

export function AppShell({ compact, children }: AppShellProps) {
  const { t } = useTranslation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    more: true,
  });
  const navigate = useNavigate();
  const location = useLocation();
  const permissions = useAuthStore((s) => s.permissions);
  const portalMode = useAuthStore((s) => s.portalMode);
  const setPortalMode = useAuthStore((s) => s.setPortalMode);
  const user = useAuthStore((s) => s.user);

  const { data: org } = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: organizationsApi.current,
  });
  useOrgDefaultLanguage(org?.language);
  useOrderLiveUpdates();
  const businessType = parseBusinessType(org?.businessType);
  const restaurantSize = parseRestaurantSize(org?.restaurantSize);
  const canErp = canAccessPortalMode(permissions, 'erp');
  const canPos = canAccessPortalMode(permissions, 'pos');
  const posOnly = canPos && !canErp;
  const inPosMode = !compact && canPos && (posOnly || location.pathname === '/pos');
  const { tablesEnabled } = useSelectedOutletTables();

  const visibleNavItems = useMemo(() => {
    return translateSections(t, navSections).flatMap((section) =>
      section.items
        .filter((item) =>
          isAdminNavPathVisible(businessType, item.to, restaurantSize, org?.enabledModules, {
            tablesEnabled,
          }),
        )
        .filter((item) => isErpNavPathAllowed(permissions, item.to))
        .filter((item) => isJobNavVisible(permissions, item.to))
        .filter((item) => item.to !== '/onboarding' || org?.setupCompleted !== true)
        .map((item) => ({ ...item, group: section.label })),
    );
  }, [
    t,
    businessType,
    restaurantSize,
    org?.enabledModules,
    org?.setupCompleted,
    permissions,
    tablesEnabled,
  ]);

  const commandItems: CommandPaletteItem[] = useMemo(
    () =>
      visibleNavItems.map((item) => ({
        id: item.to,
        label: item.label,
        group: item.group,
        icon: <NavIcon name={iconForPath(item.to)} />,
        onSelect: () => navigate(item.to),
      })),
    [visibleNavItems, navigate],
  );

  useEffect(() => {
    if (compact || !canPos) return;
    if (posOnly) {
      if (portalMode !== 'pos') setPortalMode('pos');
      if (location.pathname !== '/pos' && location.pathname !== '/profile') {
        navigate('/pos', { replace: true });
      }
      return;
    }
    if (location.pathname === '/pos' && portalMode !== 'pos' && canPos) {
      setPortalMode('pos');
    } else if (location.pathname !== '/pos' && portalMode === 'pos' && canErp) {
      setPortalMode('erp');
    }
  }, [compact, posOnly, portalMode, location.pathname, canPos, canErp, setPortalMode, navigate]);

  useEffect(() => {
    const inMore = navSections
      .find((section) => section.id === 'more')
      ?.items.some(
        (item) =>
          location.pathname === item.to ||
          (item.to !== '/' && location.pathname.startsWith(item.to)),
      );
    if (inMore) setCollapsedSections((prev) => ({ ...prev, more: false }));
  }, [location.pathname]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!inPosMode && !compact) setCommandOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inPosMode, compact]);

  function toggleSection(id: string) {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (inPosMode) {
    return (
      <div className="flex h-[100dvh] flex-col bg-bg-primary">
        <ImpersonationBanner />
        <header className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line-subtle bg-bg-secondary px-3 py-2 sm:h-14 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BrandWordmark size="sm" />
            <p className="hidden max-w-[14rem] truncate text-xs text-text-muted sm:block">{org?.name ?? user?.organizationName ?? 'Restaurant'} · POS</p>
            <PortalModeSwitch />
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="min-w-0">
              <p className="hidden text-xs text-text-muted sm:block">{t('common.outlet')}</p>
              <OutletSelector />
            </div>
            <LanguageSelect className="hidden sm:inline-flex" />
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-hidden">{children ?? <Outlet />}</main>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-bg-primary">
      <ImpersonationBanner />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden h-full min-h-0 w-64 shrink-0 flex-col overflow-hidden border-r border-line-subtle bg-bg-secondary lg:flex">
          <SidebarNav collapsedSections={collapsedSections} onToggleSection={toggleSection} />
        </aside>

        {mobileNavOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label={t('shell.closeNavigation')}
              className="absolute inset-0 animate-fade-in bg-scrim backdrop-blur-[2px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative flex h-full w-[min(18rem,85vw)] animate-slide-in-left flex-col border-r border-line-subtle bg-bg-secondary shadow-xl">
              <SidebarNav
                onNavigate={() => setMobileNavOpen(false)}
                collapsedSections={collapsedSections}
                onToggleSection={toggleSection}
              />
            </aside>
          </div>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="relative z-30 flex h-16 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-secondary/80 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
            <button
              type="button"
              aria-label={t('shell.openNavigation')}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line text-text-secondary transition-colors hover:bg-hover lg:hidden"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            {!compact ? (
              <div className="min-w-0 shrink">
                <OutletSelector />
              </div>
            ) : (
              <p className="text-sm font-medium text-text-secondary">
                {t('shell.restaurantSetup')}
              </p>
            )}
            <div className="flex min-w-0 flex-1 justify-center px-2">
              {!compact ? (
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="hidden h-10 w-full max-w-md items-center gap-2.5 rounded-xl border border-line bg-bg-card px-3.5 text-sm text-text-muted shadow-sm transition-colors hover:border-line-strong hover:text-text-secondary md:inline-flex"
                >
                  <Search size={16} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-left">
                    {t('shell.searchPlaceholder', 'Search pages and actions…')}
                  </span>
                  <kbd className="rounded-md border border-line bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                    {IS_MAC ? '⌘ K' : 'Ctrl K'}
                  </kbd>
                </button>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {!compact ? (
                <button
                  type="button"
                  aria-label={t('common.search')}
                  onClick={() => setCommandOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-subtle text-text-secondary hover:bg-hover md:hidden"
                >
                  <Search size={18} aria-hidden="true" />
                </button>
              ) : null}
              <TodayChip />
              {!compact ? <NotificationsBell /> : null}
              <ThemeToggle className="hidden sm:block" />
              {!compact ? <PortalModeSwitch className="hidden sm:inline-flex" /> : null}
              <UserMenu showModeSwitch={!compact} />
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div key={location.pathname.split('/')[1]} className="animate-fade-in">
              {children ?? <Outlet />}
            </div>
          </main>
        </div>
      </div>
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} items={commandItems} />
      <AiGuideWidget channel="admin" />
    </div>
  );
}
