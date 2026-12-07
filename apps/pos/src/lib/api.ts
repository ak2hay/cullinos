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
import type { ApiError, OrderStatus } from '@cullinos/shared';
import { useAuthStore } from '../stores/auth';
import { usePortalStore } from '../stores/portal';

export const PORTAL_ID = 'pos';

const API_BASE = resolveViteApiBase({
  viteApiUrl: import.meta.env.VITE_API_URL,
  isProd: import.meta.env.PROD,
});

/** API origin without `/api/v1`, for root-relative menu photos. */
export function apiPublicOrigin(): string {
  return API_BASE.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
}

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

/** True when the endpoint itself is missing (older API), not when the request was rejected. */
export function isRouteMissing(err: unknown): boolean {
  return err instanceof ApiRequestError && (err.status === 404 || err.status === 405);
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
  // Desktop builds load via file:// and cannot pass the Turnstile hostname check.
  if (import.meta.env.VITE_DESKTOP === 'true') {
    headers.set('X-Cullinos-Client', 'pos-desktop');
  }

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

  // Nest void handlers often return 200 with an empty body (not only 204).
  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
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

export interface Outlet {
  id: string;
  name: string;
  code: string | null;
  city: string | null;
  operatingMode?: string;
  isActive: boolean;
  posQuickKeys?: Array<{ slot: number; menuItemId: string }>;
}

export interface MenuCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface OutletMenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  /** Present when happy hour discounts `price` */
  regularPrice?: number;
  isAvailable: boolean;
  imageUrl?: string | null;
  isVeg?: boolean | null;
  taxInclusive?: boolean;
  taxRates?: Array<{ name: string; rate: number; type: string }>;
  shortCode?: string | null;
  variants?: Array<{
    id: string;
    name: string;
    price: number;
    isDefault?: boolean;
    stockMultiplier?: number | string | null;
  }>;
  modifierGroups?: Array<{
    id: string;
    name: string;
    minSelect?: number | null;
    maxSelect?: number | null;
    isRequired?: boolean;
    modifiers: Array<{ id: string; name: string; price: number }>;
  }>;
}

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  notes?: string | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  pickupCode?: string | null;
  status: OrderStatus;
  totalAmount: number;
  subtotal?: number;
  taxTotal?: number;
  discountTotal?: number;
  tipAmount?: number;
  customerName?: string | null;
  notes?: string | null;
  items?: OrderItem[];
}

export interface CashPaymentResult {
  success: boolean;
  orderId: string;
  paymentId?: string;
  alreadyPaid?: boolean;
  remaining?: number;
  paidAmount?: number;
}

export interface OnlineIntent {
  provider: 'razorpay' | 'cashfree' | string;
  orderId: string;
  paymentId: string;
  keyId?: string;
  razorpayOrderId?: string;
  cashfreeOrderId?: string;
  paymentSessionId?: string;
  mode?: 'sandbox' | 'production';
  amount: number;
  amountPaise: number;
  currency: string;
  status: string;
}

export const paymentsApi = {
  payCash: (orderId: string, amount?: number) =>
    apiRequest<CashPaymentResult>('/payments/cash', {
      method: 'POST',
      body: JSON.stringify({ orderId, amount }),
    }),

  getBalance: (orderId: string) =>
    apiRequest<{ orderId: string; total: number; remaining: number; paid: number }>(
      `/payments/orders/${orderId}/balance`,
    ),
  gatewayStatus: (outletId: string) =>
    apiRequest<{ onlineEnabled: boolean; provider: 'razorpay' | 'cashfree' | null }>(
      `/payments/gateways/status?outletId=${encodeURIComponent(outletId)}`,
    ),

  createIntent: (orderId: string, amount?: number, provider?: 'razorpay' | 'cashfree') =>
    apiRequest<OnlineIntent>('/payments/online/intent', {
      method: 'POST',
      body: JSON.stringify({ orderId, amount, provider }),
    }),

  verify: (payload: {
    provider?: 'razorpay' | 'cashfree';
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    cashfreeOrderId?: string;
  }) =>
    apiRequest<{ success: boolean; orderId: string }>('/payments/online/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface QuickOrderItem {
  menuItemId: string;
  quantity: number;
  notes?: string;
  variantId?: string;
  /** Catalogue modifiers; the server prices them from the menu. */
  modifiers?: Array<{ modifierId: string; name: string; price: number }>;
}

export const outletsApi = {
  list: () => apiRequest<Outlet[]>('/outlets'),
};

export const orgProfileApi = {
  current: () => apiRequest<{ id: string; businessType?: string | null }>('/organizations/current'),
  settings: () =>
    apiRequest<{ settings: Record<string, unknown> }>('/organizations/settings').catch(() => ({
      settings: {} as Record<string, unknown>,
    })),
};

export const menuApi = {
  getOutletMenu: (outletId: string) =>
    apiRequest<{
      outletId: string;
      categories: MenuCategory[];
      items: OutletMenuItem[];
    }>(`/menu/outlets/${outletId}?includeUnavailable=1`),
};

export interface PosTable {
  id: string;
  name: string;
}

export const tablesApi = {
  list: async (outletId: string) => {
    try {
      return await apiRequest<PosTable[]>(`/tables/outlets/${encodeURIComponent(outletId)}`);
    } catch (err) {
      if (err instanceof ApiRequestError && (err.status === 403 || err.status === 404)) return [];
      throw err;
    }
  },
};

export const posApi = {
  quickOrder: (
    payload: {
      outletId: string;
      items: QuickOrderItem[];
      autoConfirm?: boolean;
      type?: string;
      tableId?: string;
      customerId?: string;
      customerName?: string;
      tipAmount?: number;
      notes?: string;
      deliveryAddress?: string;
      deliveryPincode?: string;
      couponCode?: string;
      discountAmount?: number;
      /** Create the order, send the KOT, and record cash in this request. */
      settleCash?: boolean;
      /** Rupees. Omit to settle the full remaining balance. */
      cashAmount?: number;
    },
    idempotencyKey?: string,
  ) =>
    apiRequest<Order & { payment?: CashPaymentResult }>(
      '/pos/quick-order',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, autoConfirm: payload.autoConfirm ?? true }),
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      },
    ),

  holdOrder: (orderId: string) =>
    apiRequest<Order>(`/pos/orders/${orderId}/hold`, { method: 'POST' }),

  resumeOrder: (orderId: string) =>
    apiRequest<Order>(`/pos/orders/${orderId}/resume`, { method: 'POST' }),

  getOpenShift: (outletId: string) =>
    apiRequest<{ id: string; openedAt: string; openingCash: number; status: string } | null>(
      `/pos/shifts/open?outletId=${encodeURIComponent(outletId)}`,
    ),

  openShift: (outletId: string, openingCash = 0) =>
    apiRequest('/pos/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ outletId, openingCash }),
    }),

  closeShift: (shiftId: string, closingCash?: number) =>
    apiRequest(`/pos/shifts/${shiftId}/close`, {
      method: 'POST',
      body: JSON.stringify({ closingCash }),
    }),
};

export const ordersApi = {
  get: (id: string) => apiRequest<Order>(`/orders/${id}`),

  create: (
    payload: {
      outletId: string;
      source: 'POS';
      items: QuickOrderItem[];
      customerId?: string;
    },
    idempotencyKey?: string,
  ) =>
    apiRequest<Order>(
      '/orders',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      },
    ),

  hold: (orderId: string) =>
    apiRequest<Order>(`/orders/${orderId}/hold`, { method: 'POST' }),

  resume: (orderId: string) =>
    apiRequest<Order>(`/orders/${orderId}/resume`, { method: 'POST' }),

  applyDiscount: (
    orderId: string,
    payload: { discountAmount?: number; reason?: string; couponCode?: string },
  ) =>
    apiRequest<Order>(`/orders/${orderId}/discount`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  split: (orderId: string, itemIds: string[]) =>
    apiRequest<{ original: Order; split: Order }>(`/orders/${orderId}/split`, {
      method: 'POST',
      body: JSON.stringify({ itemIds }),
    }),

  sendEbill: (orderId: string, channel: 'email' | 'sms') =>
    apiRequest<{ success: boolean; channel: string }>(`/orders/${orderId}/ebill`, {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),
};

export interface PosCustomer {
  id: string;
  name: string;
  phone: string | null;
  loyaltyPoints: number;
}

export const customersApi = {
  search: (q: string) =>
    apiRequest<PosCustomer[]>(`/customers?q=${encodeURIComponent(q)}`),
  create: (data: { name: string; phone?: string }) =>
    apiRequest<PosCustomer>('/customers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export interface LoyaltySettings {
  pointsPerCurrency: number;
  redemptionValue: number;
  minRedeem: number;
  stampCardEnabled: boolean;
}

export interface LoyaltyReward {
  id: string;
  name: string;
  pointsCost: number;
  menuItemId: string | null;
  isActive: boolean;
  menuItem?: { id: string; name: string } | null;
}

export const loyaltyApi = {
  getSettings: () => apiRequest<LoyaltySettings>('/loyalty/settings'),
  listRewards: () => apiRequest<LoyaltyReward[]>('/loyalty/rewards'),
  redeemReward: (customerId: string, rewardId: string) =>
    apiRequest<{
      remainingPoints: number;
      freeMenuItem: { id: string; name: string; unitPrice: number } | null;
      reward: { name: string; pointsCost: number };
    }>(`/loyalty/customers/${customerId}/redeem-reward`, {
      method: 'POST',
      body: JSON.stringify({ rewardId }),
    }),
  redeem: (customerId: string, points: number, orderId?: string) =>
    apiRequest<{
      pointsRedeemed: number;
      discountAmount: number;
      remainingPoints: number;
    }>(`/loyalty/customers/${customerId}/redeem`, {
      method: 'POST',
      body: JSON.stringify({ points, orderId }),
    }),
};

export const feedbackApi = {
  surveyLink: (orderId: string) =>
    apiRequest<{ url: string; surveyToken: string; orderNumber: string }>(
      `/feedback/orders/${orderId}/survey-link`,
      { method: 'POST' },
    ),
};

export const devicesApi = {
  printProfiles: (outletId: string) =>
    apiRequest<{
      outletId: string;
      receipt: { enabled?: boolean; copies?: number };
      kot: { enabled?: boolean; copies?: number };
    }>(`/devices/print-profiles?outletId=${encodeURIComponent(outletId)}`),
};

export { CULLINOS_BRAND };
