import {
  CULLINOS_BRAND,
  createSessionRefresher,
  mapStaffLoginResponse,
  noteOrganizationSuspended,
  ORGANIZATION_SUSPENDED_CODE,
  resolveViteApiBase,
  revokeSessionCookie,
  type ApiStaffLoginResponse,
  type StaffAuthResponse,
} from '@cullinos/shared';
import type { ApiError, OrderStatus, PaginatedResponse } from '@cullinos/shared';
import { useAuthStore } from '../stores/auth';
import { usePortalStore } from '../stores/portal';

export const PORTAL_ID = 'management';

const API_BASE = resolveViteApiBase({
  viteApiUrl: import.meta.env.VITE_API_URL,
  isProd: import.meta.env.PROD,
});

const refreshSession = createSessionRefresher({
  apiBase: API_BASE,
  portalId: PORTAL_ID,
  onRefreshed: (raw) => {
    const mapped = mapStaffLoginResponse(raw);
    useAuthStore.getState().setAuth({ ...mapped, refreshToken: '' });
  },
});

useAuthStore.subscribe((state, prev) => {
  if (prev.accessToken && !state.accessToken) {
    revokeSessionCookie({ apiBase: API_BASE, portalId: PORTAL_ID });
  }
});

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function parseError(response: Response): Promise<ApiRequestError> {
  try {
    const body = (await response.json()) as ApiError;
    return new ApiRequestError(
      body.error?.message ?? 'Request failed',
      body.error?.code ?? 'UNKNOWN',
      response.status,
    );
  } catch {
    return new ApiRequestError(response.statusText || 'Request failed', 'UNKNOWN', response.status);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true,
  retried = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Cullinos-Portal', PORTAL_ID);

  const sentToken = authenticated ? useAuthStore.getState().accessToken : null;
  if (sentToken) {
    headers.set('Authorization', `Bearer ${sentToken}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    const err = await parseError(response);
    if (err.code === ORGANIZATION_SUSPENDED_CODE) {
      noteOrganizationSuspended();
      useAuthStore.getState().logout();
    }
    if (err.status === 401 && sentToken) {
      const currentToken = useAuthStore.getState().accessToken;
      if (currentToken !== sentToken) {
        // Token changed mid-flight (new login or concurrent refresh): this 401 is stale, never log the new session out.
        if (currentToken && !retried) return apiRequest<T>(path, options, authenticated, true);
      } else {
        if (!retried && (await refreshSession())) {
          return apiRequest<T>(path, options, authenticated, true);
        }
        useAuthStore.getState().logout();
      }
    }
    if (err.status === 503 && err.code === 'PORTAL_DISABLED') {
      usePortalStore.getState().setDisabled(err.message);
      useAuthStore.getState().logout();
    }
    if (err.status === 503 && err.code === 'PORTAL_MAINTENANCE') {
      usePortalStore.getState().setMaintenance(err.message);
      useAuthStore.getState().logout();
    }
    throw err;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export interface LoginPayload {
  email: string;
  password: string;
  captchaToken?: string;
}

export interface AuthResponse extends StaffAuthResponse {}

export interface PortalEntryStatus {
  enabled: boolean;
  maintenanceMessage: string | null;
}

export interface PortalStatusResponse {
  portals: Record<string, PortalEntryStatus>;
  message: string;
}

export const portalApi = {
  status: () => apiRequest<PortalStatusResponse>('/public/portal-status', {}, false),
};

export const authApi = {
  login: async (payload: LoginPayload) => {
    const raw = await apiRequest<ApiStaffLoginResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    );
    return mapStaffLoginResponse(raw);
  },
};

export interface Brand {
  id: string;
  name: string;
  code: string | null;
  isActive: boolean;
}

export interface Outlet {
  id: string;
  name: string;
  code: string | null;
  city: string | null;
  brandId: string | null;
  isActive: boolean;
}

export interface DailyDashboard {
  date: string;
  summary: {
    totalOrders: number;
    totalRevenue: number;
    averageOrderValue: number;
    openOrders: number;
    cancelledOrders: number;
  };
  hourlyBreakdown: Array<{ hour: number; orders: number; revenue: number }>;
  paymentBreakdown: Array<{ method: string; count: number; amount: number }>;
}

export interface OutletComparison {
  outletId: string;
  outletName: string;
  city?: string | null;
  zone?: string | null;
  state?: string | null;
  revenue: number;
  orders: number;
  averageOrderValue: number;
}

export interface OutletGeoFilters {
  cities: string[];
  zones: string[];
  states: string[];
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  currentStock: number;
}

export interface StockTransferPayload {
  fromOutletId: string;
  toOutletId: string;
  inventoryItemId: string;
  quantity: number;
  notes?: string;
}

export interface Franchisee {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: string;
  outletCount: number;
  agreementCount: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  totalAmount: number;
  createdAt: string;
  outletId: string;
}

export const brandsApi = {
  list: () => apiRequest<Brand[]>('/brands'),
};

export const outletsApi = {
  list: (brandId?: string) => {
    const qs = brandId ? `?brandId=${brandId}` : '';
    return apiRequest<Outlet[]>(`/outlets${qs}`);
  },
};

export const analyticsApi = {
  daily: (params?: { date?: string; outletId?: string }) => {
    const search = new URLSearchParams();
    if (params?.date) search.set('date', params.date);
    if (params?.outletId) search.set('outletId', params.outletId);
    const qs = search.toString();
    return apiRequest<DailyDashboard>(`/analytics/daily${qs ? `?${qs}` : ''}`);
  },
  outletComparison: (params?: {
    date?: string;
    brandId?: string;
    city?: string;
    zone?: string;
    state?: string;
  }) => {
    const search = new URLSearchParams();
    if (params?.date) search.set('date', params.date);
    if (params?.brandId) search.set('brandId', params.brandId);
    if (params?.city) search.set('city', params.city);
    if (params?.zone) search.set('zone', params.zone);
    if (params?.state) search.set('state', params.state);
    const qs = search.toString();
    return apiRequest<OutletComparison[]>(`/analytics/outlet-comparison${qs ? `?${qs}` : ''}`);
  },
  outletGeoFilters: (params?: { brandId?: string }) => {
    const search = new URLSearchParams();
    if (params?.brandId) search.set('brandId', params.brandId);
    const qs = search.toString();
    return apiRequest<OutletGeoFilters>(`/analytics/outlet-geo-filters${qs ? `?${qs}` : ''}`);
  },
};

export const inventoryApi = {
  listItems: () => apiRequest<InventoryItem[]>('/inventory/items'),
  transfer: (payload: StockTransferPayload) =>
    apiRequest<{ id: string }>('/inventory/transfers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const franchiseApi = {
  listFranchisees: () => apiRequest<Franchisee[]>('/franchise/franchisees'),
};

export const ordersApi = {
  list: (params?: { outletId?: string; limit?: number }) => {
    const search = new URLSearchParams();
    if (params?.outletId) search.set('outletId', params.outletId);
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return apiRequest<PaginatedResponse<Order>>(`/orders${qs ? `?${qs}` : ''}`);
  },
};

export { CULLINOS_BRAND };
