import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ItemOptionsDialog,
  PhoneField,
  phoneFieldError,
  type ItemOptionsItem,
  type ItemOptionsSelection,
  type PosGridItem,
} from '@cullinos/ui';
import {
  choiceFromSelection,
  itemHasChoices,
  loadItemChoice,
  loadShowPhotos,
  resolveItemTap,
  resolveMenuImageUrl,
  saveItemChoice,
  saveShowPhotos,
  type ChoiceItem,
} from '@cullinos/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import {
  API_BASE,
  customersApi,
  feedbackApi,
  isRouteMissing,
  loyaltyApi,
  menuApi,
  ordersApi,
  organizationsApi,
  outletsApi,
  paymentsApi,
  posApi,
  settingsApi,
} from '@/lib/api';
import { formatMoney, formatMoneyExact, generateIdempotencyKey } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import {
  findItemByShortCode,
  getPosOrderTypes,
  isBusinessType,
  isPosHoldKey,
  isPosTypeToSearchKey,
  matchesPosSearch,
  posQuickKeyLabel,
  posQuickKeySlot,
} from '@cullinos/shared';
import { AggregatorOrdersPanel } from './AggregatorOrdersPanel';
import { CartSidebar, type PosCustomer, type PosOrderType } from './CartSidebar';
import { CategoryTabs } from './CategoryTabs';
import { HeldOrdersPanel } from './HeldOrdersPanel';
import { ItemGrid } from './ItemGrid';
import { KeyboardHints } from './KeyboardHints';
import { SearchBar } from './SearchBar';
import { cartTax } from './cartTax';
import { toOrderItems, useCartStore } from './cartStore';
import { useHeldOrdersStore, type HeldOrder } from './heldOrdersStore';
import { openRazorpayCheckout } from './razorpayCheckout';
import { openCashfreeCheckout } from './cashfreeCheckout';
import { printWithProfile, type PrintableOrder } from './printHelper';

const RECENT_KEY = 'cullinos.portal-pos.recentItemIds';

const COUNTER_ORDER_LABELS: Record<PosOrderType, string> = {
  takeaway: 'Pickup',
  dine_in: 'Eat in',
  delivery: 'Delivery',
};

function loadRecentIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function toOptionsItem(item: {
  id: string;
  name: string;
  price: number;
  variants?: Array<{ id?: string; name: string; price: number }>;
  modifierGroups?: Array<{
    id?: string;
    name: string;
    minSelect?: number;
    maxSelect?: number;
    modifiers?: Array<{ id?: string; name: string; price: number }>;
  }>;
}): ItemOptionsItem {
  return {
    id: item.id,
    name: item.name,
    price: item.price,
    variants: (item.variants ?? [])
      .filter((v): v is typeof v & { id: string } => Boolean(v.id))
      .map((v) => ({ id: v.id, name: v.name, price: v.price })),
    modifierGroups: (item.modifierGroups ?? [])
      .filter((g): g is typeof g & { id: string } => Boolean(g.id))
      .map((g) => ({
        id: g.id,
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        modifiers: (g.modifiers ?? [])
          .filter((m): m is typeof m & { id: string } => Boolean(m.id))
          .map((m) => ({ id: m.id, name: m.name, price: m.price })),
      })),
  };
}

function pushRecentId(id: string) {
  const next = [id, ...loadRecentIds().filter((x) => x !== id)].slice(0, 8);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}

/**
 * Portal POS — native cashier UI inside the admin shell (uses portal auth + outlet).
 */
export function PortalPosPage() {
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);

  const outletId = useAuthStore((s) => s.selectedOutletId);

  const addItem = useCartStore((s) => s.addItem);
  const clearCart = useCartStore((s) => s.clear);
  const lines = useCartStore((s) => s.lines);
  const subtotal = useCartStore((s) => s.subtotal);

  const heldOrders = useHeldOrdersStore((s) => s.orders);
  const addHeld = useHeldOrdersStore((s) => s.addHeld);
  const removeHeld = useHeldOrdersStore((s) => s.removeHeld);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [heldPanelOpen, setHeldPanelOpen] = useState(false);
  const [optionsItem, setOptionsItem] = useState<ItemOptionsItem | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [linkedCustomer, setLinkedCustomer] = useState<PosCustomer | null>(null);
  const [orderType, setOrderType] = useState<PosOrderType>('takeaway');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryPincode, setDeliveryPincode] = useState('');
  const [tipAmount, setTipAmount] = useState(0);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [couponCode, setCouponCode] = useState('');
  const [manualDiscount, setManualDiscount] = useState(0);
  const [partialCashAmount, setPartialCashAmount] = useState<number | undefined>(undefined);
  const [unpaidOrder, setUnpaidOrder] = useState<{ id: string; orderNumber: string } | null>(
    null,
  );
  const [splitSelectIds, setSplitSelectIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentIds());
  const [showPhotos, setShowPhotos] = useState(() => loadShowPhotos());
  const [optionsInitial, setOptionsInitial] = useState<{
    variantId?: string;
    modifierIds?: string[];
  } | null>(null);
  const [mobileView, setMobileView] = useState<'menu' | 'cart'>('menu');
  const handleAddItemRef = useRef<(item: { id: string; name: string; price: number }) => void>(
    () => {},
  );
  const redeemAppliedOrderId = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const prevLineCount = useRef(lines.length);
  const cartItemCount = lines.reduce((sum, l) => sum + l.quantity, 0);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [lines]);

  useEffect(() => {
    if (prevLineCount.current > 0 && lines.length === 0 && !unpaidOrder) {
      setMobileView('menu');
    }
    prevLineCount.current = lines.length;
  }, [lines.length, unpaidOrder]);

  const outletsQuery = useQuery({
    queryKey: ['outlets'],
    queryFn: outletsApi.list,
  });

  const selectedOutlet = outletsQuery.data?.find((o) => o.id === outletId);
  const counterMode =
    selectedOutlet?.operatingMode === 'counter' || selectedOutlet?.operatingMode === 'hybrid';

  const menuQuery = useQuery({
    queryKey: ['menu', outletId],
    queryFn: () => menuApi.getOutletMenu(outletId!, { includeUnavailable: true }),
    enabled: Boolean(outletId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const shiftQuery = useQuery({
    queryKey: ['pos', 'shift', outletId],
    queryFn: () => posApi.getOpenShift(outletId!),
    enabled: Boolean(outletId),
    refetchInterval: 60_000,
  });
  const openShift = shiftQuery.data as
    | { id: string; openedAt: string; openingCash: number; status: string }
    | null
    | undefined;
  const hasOpenShift = Boolean(openShift?.id);

  const gatewayStatusQuery = useQuery({
    queryKey: ['payments', 'gateway-status', outletId],
    queryFn: () => paymentsApi.gatewayStatus(outletId!),
    enabled: Boolean(outletId),
    staleTime: 60_000,
  });
  const onlineDisabledReason =
    gatewayStatusQuery.data?.onlineEnabled === false
      ? 'UPI/card is off: connect Razorpay or Cashfree in Settings → Payments.'
      : null;

  const unpaidBalanceQuery = useQuery({
    queryKey: ['pos', 'balance', unpaidOrder?.id],
    queryFn: () => paymentsApi.getBalance(unpaidOrder!.id),
    enabled: Boolean(unpaidOrder?.id),
    refetchInterval: 15_000,
  });

  const unpaidDetailQuery = useQuery({
    queryKey: ['pos', 'order', unpaidOrder?.id],
    queryFn: () => ordersApi.get(unpaidOrder!.id),
    enabled: Boolean(unpaidOrder?.id),
  });

  const cartBill = useMemo(() => cartTax(lines, menuQuery.data?.items ?? []), [lines, menuQuery.data]);

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: settingsApi.get,
    staleTime: 60_000,
  });
  const whatsappReceiptsEnabled =
    settingsQuery.data?.settings?.whatsappReceiptsEnabled === true;

  const orgQuery = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: organizationsApi.current,
    staleTime: 60_000,
  });
  const orgBusinessType = isBusinessType(orgQuery.data?.businessType)
    ? orgQuery.data.businessType
    : null;
  const orderTypeOptions = useMemo(
    () => getPosOrderTypes(orgBusinessType, settingsQuery.data?.settings),
    [orgBusinessType, settingsQuery.data?.settings],
  );
  useEffect(() => {
    if (orderTypeOptions.length && !orderTypeOptions.includes(orderType)) {
      setOrderType(orderTypeOptions[0]);
    }
  }, [orderTypeOptions, orderType]);

  const [openingFloat, setOpeningFloat] = useState('');
  const openShiftMutation = useMutation({
    // Opening float lets the cash count at close show real variance.
    mutationFn: () => posApi.openShift(outletId!, Math.max(0, Number(openingFloat) || 0)),
    onSuccess: () => {
      setOpeningFloat('');
      queryClient.invalidateQueries({ queryKey: ['pos', 'shift', outletId] });
      setStatusMessage('Shift opened');
    },
    onError: (err) =>
      setStatusMessage(err instanceof Error ? err.message : 'Could not open shift'),
  });

  const closeShiftMutation = useMutation({
    mutationFn: () => {
      if (!openShift?.id) throw new Error('No open shift');
      return posApi.closeShift(openShift.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pos', 'shift', outletId] });
      setStatusMessage('Shift closed');
    },
    onError: (err) =>
      setStatusMessage(err instanceof Error ? err.message : 'Could not close shift'),
  });

  const splitMutation = useMutation({
    mutationFn: async () => {
      if (!unpaidOrder?.id || splitSelectIds.length === 0) {
        throw new Error('Select items to split');
      }
      return ordersApi.split(unpaidOrder.id, splitSelectIds);
    },
    onSuccess: (result) => {
      setUnpaidOrder({
        id: result.original.id,
        orderNumber: result.original.orderNumber,
      });
      setSplitSelectIds([]);
      setStatusMessage(
        `Split → #${result.split.orderNumber}. Remaining on #${result.original.orderNumber}`,
      );
      queryClient.invalidateQueries({ queryKey: ['pos', 'order', result.original.id] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'balance', result.original.id] });
    },
    onError: (err) =>
      setStatusMessage(err instanceof Error ? err.message : 'Split failed'),
  });

  const quantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of lines) map[line.menuItemId] = (map[line.menuItemId] ?? 0) + line.quantity;
    return map;
  }, [lines]);

  const filteredItems = useMemo(() => {
    const items = menuQuery.data?.items ?? [];
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCategory = !selectedCategoryId || item.categoryId === selectedCategoryId;
      return matchesCategory && matchesPosSearch(item, query);
    });
  }, [menuQuery.data?.items, selectedCategoryId, search]);

  const quickKeyItems = useMemo(() => {
    const items = menuQuery.data?.items ?? [];
    return (selectedOutlet?.posQuickKeys ?? [])
      .map((k) => ({ slot: k.slot, item: items.find((i) => i.id === k.menuItemId) }))
      .filter(
        (k): k is { slot: number; item: NonNullable<typeof k.item> } =>
          Boolean(k.item) && k.item!.isAvailable !== false,
      );
  }, [menuQuery.data?.items, selectedOutlet?.posQuickKeys]);

  const recentItems = useMemo(() => {
    const items = menuQuery.data?.items ?? [];
    return recentIds
      .map((id) => items.find((i) => i.id === id && i.isAvailable !== false))
      .filter((i): i is NonNullable<typeof i> => Boolean(i))
      .slice(0, 6);
  }, [menuQuery.data?.items, recentIds]);

  const createOrder = useCallback(async () => {
    if (!outletId || lines.length === 0) throw new Error('Cart is empty');
    const items = toOrderItems(lines);
    // One key per cart so a retried checkout returns the same order instead of a duplicate.
    idempotencyKeyRef.current ??= generateIdempotencyKey();
    const key = idempotencyKeyRef.current;
    const payload = {
      outletId,
      items,
      autoConfirm: true,
      type: counterMode ? orderType : undefined,
      customerId: linkedCustomer?.id,
      customerName: customerName || linkedCustomer?.name || undefined,
      tipAmount: tipAmount || undefined,
      notes: counterMode ? `Counter order · ${COUNTER_ORDER_LABELS[orderType]}` : undefined,
      ...(counterMode && orderType === 'delivery'
        ? {
            deliveryAddress: deliveryAddress.trim() || undefined,
            deliveryPincode: deliveryPincode.trim() || undefined,
          }
        : {}),
    };
    if (counterMode && orderType === 'delivery' && !deliveryAddress.trim()) {
      throw new Error('Enter a delivery address');
    }
    try {
      return await posApi.quickOrder(payload, key);
    } catch (err) {
      // A delivery order must not silently fall back to a plain takeaway ticket.
      if (counterMode && orderType === 'delivery') throw err;
      if (!isRouteMissing(err)) throw err;
      return ordersApi.create(
        { outletId, source: 'POS', items, customerId: linkedCustomer?.id },
        key,
      );
    }
  }, [
    outletId,
    lines,
    counterMode,
    orderType,
    customerName,
    tipAmount,
    linkedCustomer,
    deliveryAddress,
    deliveryPincode,
  ]);

  const resetCustomer = useCallback(() => {
    setCustomerName('');
    setCustomerPhone('');
    setLinkedCustomer(null);
    setTipAmount(0);
    setRedeemPoints(0);
    setDeliveryAddress('');
    setDeliveryPincode('');
  }, []);

  const finishPaid = useCallback(
    (
      order: {
        id?: string;
        orderNumber: string;
        customerName?: string | null;
        notes?: string | null;
        subtotal?: number;
        taxTotal?: number;
        totalAmount?: number;
        taxLines?: Array<{ taxName: string; amount: number; rate?: number }>;
        items?: Array<{
          name: string;
          quantity: number;
          unitPrice: number;
          notes?: string | null;
          hsnCode?: string | null;
        }>;
      },
      method: string,
      opts: { fromCart: boolean },
    ) => {
      const autoWhatsapp =
        whatsappReceiptsEnabled &&
        Boolean(linkedCustomer?.phone?.trim() || customerPhone.trim());

      if (opts.fromCart) {
        clearCart();
        resetCustomer();
        idempotencyKeyRef.current = null;
      }
      setUnpaidOrder(null);
      setSplitSelectIds([]);
      setPartialCashAmount(undefined);
      setCouponCode('');
      setManualDiscount(0);
      redeemAppliedOrderId.current = null;
      setStatusMessage(`Order #${order.orderNumber} paid · ${method}`);
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'shift', outletId] });

      if (autoWhatsapp && order.id) {
        void ordersApi
          .sendEbill(order.id, 'whatsapp')
          .then(() => {
            setStatusMessage(`Order #${order.orderNumber} paid · ${method} · WhatsApp sent`);
          })
          .catch((err) => {
            setStatusMessage(
              err instanceof Error
                ? `Paid · WhatsApp e-bill failed: ${err.message}`
                : 'Paid · WhatsApp e-bill failed',
            );
          });
      }

      if (outletId) {
        const toRupees = (paise: number) => paise / 100;
        void (async () => {
          // The create response predates discounts, redemptions and payments; print the settled bill.
          const latest = order.id
            ? await ordersApi.get(order.id).catch(() => null)
            : null;
          const bill = latest ?? order;
          const printable: PrintableOrder = {
            orderNumber: bill.orderNumber,
            customerName: bill.customerName,
            notes: bill.notes,
            outletName: selectedOutlet?.name ?? null,
            subtotal: toRupees(bill.subtotal ?? 0),
            taxTotal: toRupees(bill.taxTotal ?? 0),
            discountTotal: toRupees(latest?.discountTotal ?? 0),
            tipAmount: toRupees(latest?.tipAmount ?? 0),
            total: toRupees(bill.totalAmount ?? 0),
            taxLines: (bill.taxLines ?? []).map((t) => ({
              taxName: t.taxName,
              amount: toRupees(t.amount),
              rate: t.rate,
            })),
            gstin: selectedOutlet?.gstin ?? null,
            items: (bill.items ?? []).map((item) => ({
              name: item.name,
              quantity: item.quantity,
              unitPrice: toRupees(item.unitPrice),
              notes: item.notes,
              hsnCode: 'hsnCode' in item ? ((item.hsnCode as string | null | undefined) ?? null) : null,
            })),
          };
          if (order.id) {
            try {
              const survey = await feedbackApi.surveyLink(order.id);
              printable.feedbackUrl = survey.url;
            } catch {
              /* optional */
            }
          }
          if (opts.fromCart) {
            await printWithProfile('kot', outletId, printable, {
              orderId: order.id,
            }).catch(() => undefined);
          }
          await printWithProfile('receipt', outletId, printable, {
            orderId: order.id,
          }).catch(() => undefined);
        })();
      }
    },
    [
      clearCart,
      customerPhone,
      linkedCustomer?.phone,
      outletId,
      queryClient,
      resetCustomer,
      selectedOutlet?.gstin,
      selectedOutlet?.name,
      whatsappReceiptsEnabled,
    ],
  );

  const loyaltySettingsQuery = useQuery({
    queryKey: ['loyalty', 'settings'],
    queryFn: loyaltyApi.getSettings,
    enabled: Boolean(linkedCustomer),
  });

  const checkoutMutation = useMutation({
    mutationFn: async (input: {
      tender: 'cash' | 'online';
      orderId?: string;
      orderNumber?: string;
    }) => {
      const settings = loyaltySettingsQuery.data;
      if (redeemPoints > 0) {
        if (!linkedCustomer) throw new Error('Link a customer to redeem points');
        if (!settings) throw new Error('Loyalty settings unavailable');
        if (redeemPoints < settings.minRedeem) {
          throw new Error(`Minimum ${settings.minRedeem} points to redeem`);
        }
        if (redeemPoints > linkedCustomer.loyaltyPoints) {
          throw new Error('Not enough loyalty points');
        }
        const discountRupees = redeemPoints * settings.redemptionValue;
        const cartRupees = subtotal() / 100 + (tipAmount || 0);
        if (discountRupees > cartRupees) {
          throw new Error('Loyalty discount cannot exceed order total');
        }
      }

      const order = input.orderId
        ? { id: input.orderId, orderNumber: input.orderNumber ?? input.orderId }
        : await createOrder();

      if (
        linkedCustomer &&
        redeemPoints > 0 &&
        redeemAppliedOrderId.current !== order.id
      ) {
        try {
          const result = await loyaltyApi.redeem(
            linkedCustomer.id,
            redeemPoints,
            order.id,
          );
          redeemAppliedOrderId.current = order.id;
          setLinkedCustomer((c) =>
            c ? { ...c, loyaltyPoints: result.remainingPoints } : c,
          );
          setRedeemPoints(0);
        } catch (err) {
          setUnpaidOrder({ id: order.id, orderNumber: order.orderNumber });
          throw err instanceof Error ? err : new Error('Loyalty redeem failed');
        }
      }

      const fromCart = !input.orderId;

      if (couponCode.trim() || manualDiscount > 0) {
        await ordersApi.applyDiscount(order.id, {
          couponCode: couponCode.trim() || undefined,
          discountAmount: manualDiscount > 0 ? manualDiscount : undefined,
          reason: manualDiscount > 0 ? 'POS manual discount' : undefined,
        });
        // Applied server-side; a retry must not stack the same discount again.
        setCouponCode('');
        setManualDiscount(0);
      }

      if (input.tender === 'cash') {
        if (!hasOpenShift) {
          throw new Error('Open a cashier shift before taking cash');
        }
        const cashResult = await paymentsApi.payCash(order.id, partialCashAmount);
        if (cashResult.remaining != null && cashResult.remaining > 0) {
          setUnpaidOrder({ id: order.id, orderNumber: order.orderNumber });
          setPartialCashAmount(undefined);
          setStatusMessage(`Partial cash recorded. Remaining ₹${cashResult.remaining}`);
          if (fromCart) clearCart();
          queryClient.invalidateQueries({ queryKey: ['pos', 'balance', order.id] });
          queryClient.invalidateQueries({ queryKey: ['pos', 'shift', outletId] });
          return { order, method: 'Cash (partial)', partial: true as const, fromCart };
        }
        return { order, method: 'Cash', partial: false as const, fromCart };
      }

      const bal = await paymentsApi.getBalance(order.id);
      const payAmount =
        partialCashAmount != null && partialCashAmount > 0
          ? Math.min(partialCashAmount, bal.remaining)
          : undefined;
      const intent = await paymentsApi.createIntent(order.id, payAmount);
      try {
        if (intent.provider === 'cashfree') {
          if (!intent.paymentSessionId || !intent.cashfreeOrderId) {
            throw new Error('Cashfree session is missing. Configure it in Settings → Payments.');
          }
          await openCashfreeCheckout({
            paymentSessionId: intent.paymentSessionId,
            cashfreeOrderId: intent.cashfreeOrderId,
            mode: intent.mode,
          });
          await paymentsApi.verify({
            provider: 'cashfree',
            cashfreeOrderId: intent.cashfreeOrderId,
          });
        } else {
          const key = intent.keyId;
          if (!key || !intent.razorpayOrderId) {
            throw new Error(
              'Razorpay is not configured. Add the Key ID in Settings → Payments.',
            );
          }
          const result = await openRazorpayCheckout({
            key,
            amountPaise: intent.amountPaise,
            currency: intent.currency,
            razorpayOrderId: intent.razorpayOrderId,
            description: `Order #${order.orderNumber}`,
          });
          await paymentsApi.verify({
            provider: 'razorpay',
            razorpayOrderId: result.razorpay_order_id,
            razorpayPaymentId: result.razorpay_payment_id,
            razorpaySignature: result.razorpay_signature,
          });
        }
        const after = await paymentsApi.getBalance(order.id);
        if (after.remaining > 0) {
          setUnpaidOrder({ id: order.id, orderNumber: order.orderNumber });
          setPartialCashAmount(undefined);
          setStatusMessage(`Partial UPI recorded. Remaining ₹${after.remaining}`);
          if (fromCart) clearCart();
          return { order, method: 'UPI (partial)', partial: true as const, fromCart };
        }
        return { order, method: 'UPI / card', partial: false as const, fromCart };
      } catch (err) {
        setUnpaidOrder({ id: order.id, orderNumber: order.orderNumber });
        if (fromCart) {
          clearCart();
          resetCustomer();
        }
        throw err;
      }
    },
    onSuccess: ({ order, method, partial, fromCart }) => {
      if (partial) return;
      finishPaid(order, method, { fromCart });
    },
    onError: (err) => {
      setStatusMessage(err instanceof Error ? err.message : 'Checkout failed');
    },
  });

  const holdMutation = useMutation({
    mutationFn: async () => {
      if (!outletId || lines.length === 0) throw new Error('Cart is empty');
      const items = toOrderItems(lines);
      const key = generateIdempotencyKey();
      let order;
      try {
        order = await posApi.quickOrder({ outletId, items, autoConfirm: false }, key);
        order = await posApi.holdOrder(order.id);
      } catch (err) {
        if (!isRouteMissing(err)) throw err;
        order = await ordersApi.create({ outletId, source: 'POS', items }, key);
        order = await ordersApi.hold(order.id);
      }
      return order;
    },
    onSuccess: (order) => {
      addHeld({
        id: order.id,
        orderNumber: order.orderNumber,
        heldAt: new Date().toISOString(),
        lines: [...lines],
        subtotal: subtotal(),
      });
      clearCart();
      setStatusMessage(`Order ${order.orderNumber} held`);
    },
    onError: (err) => {
      setStatusMessage(err instanceof Error ? err.message : 'Hold failed');
    },
  });

  const lookupMutation = useMutation({
    mutationFn: async () => {
      const q = customerPhone.trim();
      const invalid = phoneFieldError(q, { required: true });
      if (invalid) throw new Error(invalid);
      const local = q.replace(/\D/g, '').slice(-10);
      const matches = await customersApi.list(local);
      const exact = matches.find((c) => c.phone?.replace(/\D/g, '').slice(-10) === local);
      if (exact) {
        return {
          id: exact.id,
          name: exact.name,
          phone: exact.phone,
          loyaltyPoints: exact.loyaltyPoints,
        };
      }
      const name = customerName.trim() || `Guest ${local.slice(-4)}`;
      const created = await customersApi.create({ name, phone: q });
      return {
        id: created.id,
        name: created.name,
        phone: created.phone,
        loyaltyPoints: created.loyaltyPoints,
      };
    },
    onSuccess: (customer) => {
      setLinkedCustomer(customer);
      if (customer.name) setCustomerName(customer.name);
      setRedeemPoints(0);
      setStatusMessage(`${customer.name} · ${customer.loyaltyPoints} loyalty points`);
    },
    onError: (err) => {
      setStatusMessage(err instanceof Error ? err.message : 'Customer lookup failed');
    },
  });

  const rewardsQuery = useQuery({
    queryKey: ['loyalty', 'rewards'],
    queryFn: loyaltyApi.listRewards,
    enabled: Boolean(linkedCustomer),
  });

  const redeemRewardMutation = useMutation({
    mutationFn: (rewardId: string) => {
      if (!linkedCustomer) throw new Error('Link a customer first');
      return loyaltyApi.redeemReward(linkedCustomer.id, rewardId);
    },
    onSuccess: (result) => {
      setLinkedCustomer((c) => (c ? { ...c, loyaltyPoints: result.remainingPoints } : c));
      if (result.freeMenuItem) {
        addItem({
          id: result.freeMenuItem.id,
          name: `${result.freeMenuItem.name} (reward)`,
          price: 0,
        });
      }
      setStatusMessage(`Redeemed ${result.reward.name} (−${result.reward.pointsCost} pts)`);
      queryClient.invalidateQueries({ queryKey: ['loyalty', 'rewards'] });
    },
    onError: (err) => {
      setStatusMessage(err instanceof Error ? err.message : 'Redeem failed');
    },
  });

  const affordableRewards = useMemo(() => {
    const points = linkedCustomer?.loyaltyPoints ?? 0;
    return (rewardsQuery.data ?? [])
      .filter((r) => r.isActive)
      .map((r) => ({
        id: r.id,
        name: r.name,
        pointsCost: r.pointsCost,
        affordable: points >= r.pointsCost,
      }));
  }, [rewardsQuery.data, linkedCustomer?.loyaltyPoints]);

  const resumeHeld = useCallback(
    async (held: HeldOrder) => {
      // The held order already exists server-side; paying it must not create a second order.
      if (lines.length > 0 || unpaidOrder) {
        setStatusMessage('Finish or hold the current bill before resuming another');
        return;
      }
      try {
        await posApi
          .resumeOrder(held.id)
          .catch((err) => (isRouteMissing(err) ? ordersApi.resume(held.id) : Promise.reject(err)));
        removeHeld(held.id);
        setUnpaidOrder({ id: held.id, orderNumber: held.orderNumber });
        setHeldPanelOpen(false);
        setMobileView('cart');
        setStatusMessage(`Resumed ${held.orderNumber} — take payment`);
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : 'Resume failed');
      }
    },
    [lines.length, removeHeld, unpaidOrder],
  );

  const handleCash = useCallback(() => {
    if (!hasOpenShift) {
      setStatusMessage('Open a cashier shift before taking cash');
      return;
    }
    if (!checkoutMutation.isPending && (lines.length > 0 || unpaidOrder)) {
      checkoutMutation.mutate({
        tender: 'cash',
        ...(unpaidOrder
          ? { orderId: unpaidOrder.id, orderNumber: unpaidOrder.orderNumber }
          : {}),
      });
    }
  }, [checkoutMutation, lines.length, hasOpenShift, unpaidOrder]);

  const handleOnline = useCallback(() => {
    if (!checkoutMutation.isPending && (lines.length > 0 || unpaidOrder)) {
      checkoutMutation.mutate({
        tender: 'online',
        ...(unpaidOrder
          ? { orderId: unpaidOrder.id, orderNumber: unpaidOrder.orderNumber }
          : {}),
      });
    }
  }, [checkoutMutation, lines.length, unpaidOrder]);

  const handleHold = useCallback(() => {
    if (!holdMutation.isPending && lines.length > 0) {
      holdMutation.mutate();
    }
  }, [holdMutation, lines.length]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      const isSearch = target === searchRef.current;
      const modalOpen =
        Boolean(optionsItem) || Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]'));

      if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }

      const slot = posQuickKeySlot(e);
      if (slot != null && !optionsItem) {
        const bound = quickKeyItems.find((k) => k.slot === slot);
        if (bound) {
          e.preventDefault();
          handleAddItemRef.current(bound.item);
        }
        return;
      }

      if (isPosHoldKey(e) && !modalOpen) {
        e.preventDefault();
        handleHold();
        return;
      }

      if (!isInput && !modalOpen && isPosTypeToSearchKey(e)) {
        e.preventDefault();
        setSearch((prev) => prev + e.key);
        searchRef.current?.focus();
        return;
      }

      if (!isInput && !modalOpen && e.key === 'Backspace' && searchRef.current?.value) {
        e.preventDefault();
        setSearch((prev) => prev.slice(0, -1));
        searchRef.current.focus();
        return;
      }

      if (isSearch && e.key === 'Escape') {
        e.preventDefault();
        if (searchRef.current?.value) setSearch('');
        else searchRef.current?.blur();
        return;
      }

      if (isInput && e.key !== 'Escape') return;
      if (modalOpen) return;

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleCash();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clearCart();
        setStatusMessage('Cart cleared');
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCash, handleHold, clearCart, quickKeyItems, optionsItem]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = setTimeout(() => setStatusMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  function asChoiceItem(item: {
    id: string;
    name: string;
    price: number;
    variants?: Array<{ id?: string; name: string; price: number; isDefault?: boolean }>;
    modifierGroups?: Array<{
      id?: string;
      name: string;
      minSelect?: number;
      maxSelect?: number;
      isRequired?: boolean;
      modifiers?: Array<{ id?: string; name: string; price: number }>;
    }>;
  }): ChoiceItem {
    return {
      id: item.id,
      name: item.name,
      price: item.price,
      variants: (item.variants ?? [])
        .filter((v): v is typeof v & { id: string } => Boolean(v.id))
        .map((v) => ({ id: v.id, name: v.name, price: v.price, isDefault: v.isDefault })),
      modifierGroups: (item.modifierGroups ?? [])
        .filter((g): g is typeof g & { id: string } => Boolean(g.id))
        .map((g) => ({
          id: g.id,
          name: g.name,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          isRequired: g.isRequired,
          modifiers: (g.modifiers ?? [])
            .filter((m): m is typeof m & { id: string } => Boolean(m.id))
            .map((m) => ({ id: m.id, name: m.name, price: m.price })),
        })),
    };
  }
  handleAddItemRef.current = handleAddItem;

  function handleSearchSubmit(value: string) {
    const items = (menuQuery.data?.items ?? []).filter((i) => i.isAvailable !== false);
    const match =
      findItemByShortCode(items, value) ?? (filteredItems.length === 1 ? filteredItems[0] : undefined);
    if (!match) {
      if (value.trim()) setStatusMessage(`No item with code “${value.trim()}”`);
      return;
    }
    handleAddItem(match);
    setSearch('');
  }

  function rememberAndAdd(
    itemId: string,
    selection: {
      name: string;
      unitPrice: number;
      variantId?: string;
      modifiers: Array<{ modifierId: string; name: string; price: number }>;
    },
  ) {
    saveItemChoice(
      itemId,
      choiceFromSelection({ ...selection, menuItemId: itemId }),
    );
    addItem({
      id: itemId,
      name: selection.name,
      price: selection.unitPrice,
      variantId: selection.variantId,
      modifiers: selection.modifiers,
    });
    setRecentIds(pushRecentId(itemId));
    setStatusMessage(`Added ${selection.name}`);
  }

  function handleAddItem(item: { id: string; name: string; price: number }) {
    const full = menuQuery.data?.items.find((i) => i.id === item.id);
    if (!full || full.isAvailable === false) return;
    const choice = asChoiceItem(full);
    const tap = resolveItemTap(choice, loadItemChoice(full.id));
    if (tap.needsModal) {
      setOptionsInitial(loadItemChoice(full.id));
      setOptionsItem(toOptionsItem(full));
      return;
    }
    rememberAndAdd(full.id, tap.selection);
  }

  function handleCustomize(item: PosGridItem) {
    const full = menuQuery.data?.items.find((i) => i.id === item.id);
    if (!full || full.isAvailable === false) return;
    setOptionsInitial(loadItemChoice(full.id));
    setOptionsItem(toOptionsItem(full));
  }

  function handleOptionsConfirm(selection: ItemOptionsSelection) {
    rememberAndAdd(selection.menuItemId, selection);
    setOptionsItem(null);
    setOptionsInitial(null);
  }

  if (!outletId) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-text-secondary">
        Select an outlet to start cashiering.
      </div>
    );
  }

  const emptyMenu = !menuQuery.isLoading && (menuQuery.data?.items?.length ?? 0) === 0;
  const menuImageById = new Map(
    (menuQuery.data?.items ?? []).map((item) => [
      item.id,
      resolveMenuImageUrl(item.imageUrl, API_BASE),
    ]),
  );

  return (
    <div className="pos-theme flex h-full min-h-0 flex-col bg-bg-primary text-text-primary">
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-bg-card px-3 py-2">
        <div className="min-w-0 flex-1">
          <SearchBar
            ref={searchRef}
            value={search}
            onChange={setSearch}
            onSubmit={handleSearchSubmit}
          />
        </div>
        <div
          role="radiogroup"
          aria-label="Menu view"
          className="flex h-10 shrink-0 items-center rounded-xl border border-line bg-bg-card p-0.5 shadow-sm"
        >
          {[
            { photos: true, label: 'Photo grid', Icon: LayoutGrid },
            { photos: false, label: 'Compact list', Icon: List },
          ].map(({ photos, label, Icon }) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={showPhotos === photos}
              aria-label={label}
              title={label}
              onClick={() => {
                setShowPhotos(photos);
                saveShowPhotos(photos);
              }}
              className={`flex h-8 w-9 items-center justify-center rounded-lg transition ${
                showPhotos === photos
                  ? 'bg-brand-primary text-on-brand'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
            </button>
          ))}
        </div>
        <div className="shrink-0">
          <AggregatorOrdersPanel outletId={outletId} onStatus={setStatusMessage} />
        </div>
        <div className="relative shrink-0">
          <HeldOrdersPanel
            orders={heldOrders}
            onResume={resumeHeld}
            onDismiss={removeHeld}
            open={heldPanelOpen}
            onToggle={() => setHeldPanelOpen((v) => !v)}
          />
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-bg-card/70 px-3 py-1.5 text-xs">
        <div className="w-full min-w-[13rem] sm:w-64">
          <PhoneField
            compact
            label="Customer mobile (loyalty)"
            placeholder="Customer mobile (loyalty)"
            value={customerPhone}
            onChange={setCustomerPhone}
          />
        </div>
        <button
          type="button"
          disabled={lookupMutation.isPending || !customerPhone.trim()}
          onClick={() => lookupMutation.mutate()}
          className="h-8 rounded-lg border border-line bg-bg-elevated px-3 text-xs font-medium disabled:opacity-40"
        >
          {lookupMutation.isPending ? '…' : 'Find'}
        </button>
        {linkedCustomer ? (
          <div className="flex h-8 min-w-0 items-center gap-2 rounded-lg border border-brand-primary/30 bg-brand-primary/10 px-2">
            <p className="min-w-0 truncate">
              <span className="font-medium">{linkedCustomer.name}</span>
              <span className="ml-1.5 text-brand-ink">{linkedCustomer.loyaltyPoints} pts</span>
            </p>
            <button
              type="button"
              onClick={() => {
                setLinkedCustomer(null);
                setCustomerPhone('');
                setRedeemPoints(0);
              }}
              className="shrink-0 text-text-muted hover:text-text-primary"
            >
              Clear
            </button>
          </div>
        ) : null}

        <div className="ml-auto flex min-w-0 items-center gap-2">
          {hasOpenShift ? (
            <>
              <p className="flex min-w-0 items-center gap-1.5 truncate font-semibold text-status-success">
                <span className="h-2 w-2 shrink-0 rounded-full bg-status-success" />
                Shift open
                {openShift?.openedAt
                  ? ` · since ${new Date(openShift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </p>
              <button
                type="button"
                disabled={closeShiftMutation.isPending}
                onClick={() => closeShiftMutation.mutate()}
                className="h-7 rounded-md border border-line px-2.5 font-semibold transition hover:border-status-error/40"
              >
                {closeShiftMutation.isPending ? 'Closing…' : 'Close shift'}
              </button>
            </>
          ) : (
            <>
              <p className="flex min-w-0 items-center gap-1.5 truncate font-semibold text-status-warning">
                <span className="h-2 w-2 shrink-0 rounded-full bg-status-warning" />
                No open shift — cash blocked
              </p>
              <label className="flex items-center gap-1 text-text-muted">
                Cash in drawer ₹
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  placeholder="0"
                  className="h-7 w-20 rounded-md border border-line bg-bg-primary px-2 text-right font-mono outline-none focus:border-brand-primary"
                />
              </label>
              <button
                type="button"
                disabled={openShiftMutation.isPending}
                onClick={() => openShiftMutation.mutate()}
                className="h-7 rounded-md bg-brand-primary px-2.5 font-semibold text-on-brand"
              >
                {openShiftMutation.isPending ? 'Opening…' : 'Open shift'}
              </button>
            </>
          )}
        </div>
      </div>

      {statusMessage ? (
        <div
          role="status"
          className="animate-[fadeIn_0.2s_ease] border-b border-brand-primary/30 bg-brand-primary/15 px-4 py-1.5 text-center text-xs font-medium text-brand-ink"
        >
          {statusMessage}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:gap-3 lg:p-3">
        <main
          className={`${
            mobileView === 'cart' ? 'hidden lg:flex' : 'flex'
          } min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 lg:p-0`}
        >
          {menuQuery.isLoading ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3" aria-busy="true">
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="h-56 animate-pulse rounded-2xl border border-line bg-bg-card" />
              ))}
            </div>
          ) : menuQuery.error ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-status-error">
              <p>{menuQuery.error instanceof Error ? menuQuery.error.message : 'Failed to load menu'}</p>
              <button
                type="button"
                onClick={() => void menuQuery.refetch()}
                className="h-10 rounded-xl border border-line bg-bg-card px-4 text-sm font-semibold text-text-primary"
              >
                Try again
              </button>
            </div>
          ) : emptyMenu ? (
            <ItemGrid items={[]} onAdd={handleAddItem} emptyHint="No menu items yet." />
          ) : (
            <>
              <CategoryTabs
                categories={menuQuery.data?.categories ?? []}
                selectedId={selectedCategoryId}
                onSelect={setSelectedCategoryId}
              />
              {quickKeyItems.length > 0 ? (
                <section className="flex shrink-0 items-center gap-2 overflow-x-auto pb-1" aria-label="Quick keys">
                  {quickKeyItems.map(({ slot, item }) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => handleAddItem(item)}
                      className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-brand-primary/40 bg-brand-primary/10 px-3 text-sm font-medium transition hover:border-brand-primary active:scale-95"
                    >
                      <kbd className="rounded border border-line bg-bg-card px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
                        {posQuickKeyLabel(slot)}
                      </kbd>
                      {item.name}
                    </button>
                  ))}
                </section>
              ) : null}
              {recentItems.length > 0 && !search && !selectedCategoryId ? (
                <section className="flex shrink-0 items-center gap-2">
                  <p className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    Recent
                  </p>
                  <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-0.5">
                    {recentItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleAddItem(item)}
                        className="h-9 shrink-0 rounded-full border border-line bg-bg-card px-3.5 text-sm font-medium transition hover:border-brand-primary/50 active:scale-95"
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ItemGrid
                  items={filteredItems.map((item) => ({
                    id: item.id,
                    name: item.name,
                    price: item.price,
                    regularPrice: item.regularPrice,
                    isAvailable: item.isAvailable !== false,
                    imageUrl: menuImageById.get(item.id),
                    isVeg: item.isVeg,
                    categoryId: item.categoryId,
                    customizable: itemHasChoices(asChoiceItem(item)),
                  }))}
                  quantities={quantities}
                  showPhotos={showPhotos}
                  onAdd={handleAddItem}
                  onCustomize={handleCustomize}
                  emptyHint={search ? `No items match “${search}”.` : undefined}
                />
              </div>
              <KeyboardHints />
            </>
          )}
        </main>

        {mobileView === 'menu' && (cartItemCount > 0 || unpaidOrder) ? (
          <div className="shrink-0 border-t border-line bg-bg-card px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
            <button
              type="button"
              onClick={() => setMobileView('cart')}
              className="flex h-12 w-full items-center justify-between gap-3 rounded-xl bg-brand-primary px-4 text-on-brand shadow-lg active:scale-[0.99]"
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-bg-primary/20 px-2 font-mono">
                  {cartItemCount}
                </span>
                {cartItemCount === 1 ? 'item' : 'items'}
              </span>
              <span className="flex items-center gap-2 text-sm font-bold">
                {unpaidOrder && cartItemCount === 0 ? 'Pending payment' : formatMoneyExact(cartBill.totalPaise)}
                <span aria-hidden="true">→</span>
                <span>View cart</span>
              </span>
            </button>
          </div>
        ) : null}

        <div
          className={`${
            mobileView === 'menu' ? 'hidden lg:flex' : 'flex'
          } min-h-0 w-full flex-1 flex-col p-2 lg:h-full lg:w-[24rem] lg:flex-none lg:p-0 xl:w-[26rem]`}
        >
        <CartSidebar
          onBack={() => setMobileView('menu')}
          onCash={handleCash}
          onOnline={handleOnline}
          cashDisabled={!hasOpenShift}
          onlineDisabledReason={onlineDisabledReason}
          unpaidOrder={unpaidOrder}
          unpaidBalance={unpaidBalanceQuery.data ?? null}
          splitItems={(unpaidDetailQuery.data?.items ?? []).map((it) => ({
            id: it.id,
            name: it.name,
            quantity: it.quantity,
          }))}
          splitSelectedIds={splitSelectIds}
          onToggleSplitItem={(id) =>
            setSplitSelectIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
            )
          }
          onSplit={() => splitMutation.mutate()}
          splitLoading={splitMutation.isPending}
          onRetryUnpaidCash={() =>
            unpaidOrder &&
            hasOpenShift &&
            checkoutMutation.mutate({
              tender: 'cash',
              orderId: unpaidOrder.id,
              orderNumber: unpaidOrder.orderNumber,
            })
          }
          onRetryUnpaidOnline={() =>
            unpaidOrder &&
            checkoutMutation.mutate({
              tender: 'online',
              orderId: unpaidOrder.id,
              orderNumber: unpaidOrder.orderNumber,
            })
          }
          onHold={handleHold}
          onClear={() => {
            clearCart();
            setStatusMessage('Cart cleared');
          }}
          checkoutLoading={checkoutMutation.isPending}
          holdLoading={holdMutation.isPending}
          counterMode={counterMode}
          customerName={customerName}
          onCustomerNameChange={setCustomerName}
          customerPhone={customerPhone}
          onCustomerPhoneChange={setCustomerPhone}
          onLookupCustomer={() => lookupMutation.mutate()}
          customerLookupLoading={lookupMutation.isPending}
          linkedCustomer={linkedCustomer}
          onClearCustomer={() => {
            setLinkedCustomer(null);
            setCustomerPhone('');
            setRedeemPoints(0);
          }}
          orderType={orderType}
          onOrderTypeChange={setOrderType}
          orderTypeOptions={orderTypeOptions}
          deliveryAddress={deliveryAddress}
          onDeliveryAddressChange={setDeliveryAddress}
          deliveryPincode={deliveryPincode}
          onDeliveryPincodeChange={setDeliveryPincode}
          tipAmount={tipAmount}
          bill={cartBill}
          lineImage={(id) => menuImageById.get(id)}
          onTipChange={setTipAmount}
          couponCode={couponCode}
          onCouponCodeChange={setCouponCode}
          manualDiscount={manualDiscount}
          onManualDiscountChange={setManualDiscount}
          partialCashAmount={partialCashAmount}
          onPartialCashAmountChange={setPartialCashAmount}
          rewards={affordableRewards}
          onRedeemReward={(id) => redeemRewardMutation.mutate(id)}
          redeemRewardLoading={redeemRewardMutation.isPending}
          redeemPoints={redeemPoints}
          onRedeemPointsChange={setRedeemPoints}
          loyaltySettings={
            loyaltySettingsQuery.data
              ? {
                  minRedeem: loyaltySettingsQuery.data.minRedeem,
                  redemptionValue: loyaltySettingsQuery.data.redemptionValue,
                }
              : null
          }
        />
        </div>
      </div>
      <ItemOptionsDialog
        item={optionsItem}
        initial={optionsInitial}
        onClose={() => {
          setOptionsItem(null);
          setOptionsInitial(null);
        }}
        onConfirm={handleOptionsConfirm}
        formatMoney={formatMoney}
      />
    </div>
  );
}
