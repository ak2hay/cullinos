import { Link, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BUSINESS_TYPES,
  RESTAURANT_SIZES,
  defaultLandingPath,
  isAdminNavPathVisible,
  missingPlanModule,
  type BusinessType,
  type RestaurantSize,
} from '@cullinos/shared';
import { organizationsApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useSelectedOutletTables } from '@/lib/outlet-tables';

function parseBusinessType(value: string | null | undefined): BusinessType | null {
  if (!value) return null;
  return (BUSINESS_TYPES as readonly string[]).includes(value)
    ? (value as BusinessType)
    : null;
}

function parseRestaurantSize(value: string | null | undefined): RestaurantSize | null {
  if (!value) return null;
  return (RESTAURANT_SIZES as readonly string[]).includes(value)
    ? (value as RestaurantSize)
    : null;
}

/** Redirect away from feature-gated routes hidden for this business type. */
export function BusinessTypeRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data: org, isLoading } = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: organizationsApi.current,
  });
  const outletTables = useSelectedOutletTables();

  if (isLoading || outletTables.isLoading) return null;

  const businessType = parseBusinessType(org?.businessType);
  const restaurantSize = parseRestaurantSize(org?.restaurantSize);
  const path = `/${location.pathname.split('/').filter(Boolean)[0] ?? ''}`;
  const normalized = path === '/' ? '/' : path;

  // Paid feature: say so, rather than bouncing to the dashboard or showing a raw 403.
  if (missingPlanModule(normalized, org?.enabledModules)) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Not included in your plan</h1>
        <p className="mt-2 text-sm text-text-secondary">
          {org?.planName ? `Your ${org.planName} plan` : 'Your plan'} does not include this page. Upgrade to unlock it.
        </p>
        <Link
          to="/billing"
          className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand-primary px-4 text-sm font-semibold text-on-brand"
        >
          See plans
        </Link>
      </div>
    );
  }
  if (
    !isAdminNavPathVisible(businessType, normalized, restaurantSize, org?.enabledModules, {
      tablesEnabled: outletTables.tablesEnabled,
    })
  ) {
    return <Navigate to="/" replace />;
  }

  return children;
}

/** Index route: staff without dashboard access start on the page they work in. */
export function RoleHome({ children }: { children: React.ReactNode }) {
  const permissions = useAuthStore((s) => s.permissions);
  const { data: org, isLoading } = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: organizationsApi.current,
  });
  if (isLoading) return null;
  const businessType = parseBusinessType(org?.businessType);
  const restaurantSize = parseRestaurantSize(org?.restaurantSize);
  const landing = defaultLandingPath(permissions, (path) =>
    isAdminNavPathVisible(businessType, path, restaurantSize, org?.enabledModules),
  );
  return landing === '/' ? children : <Navigate to={landing} replace />;
}
