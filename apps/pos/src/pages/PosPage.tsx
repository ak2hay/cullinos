import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateMixedGst } from '@cullinos/tax-engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, List, LogOut, Printer, ShoppingBag } from 'lucide-react';
import {
  findItemByShortCode,
  getPosOrderTypes,
  isBusinessType,
  matchesPosSearch,
  posQuickKeyLabel,
  posQuickKeySlot,
} from '@cullinos/shared';
import {
  ItemOptionsDialog,
  phoneFieldError,
  type ItemOptionsItem,
  type ItemOptionsSelection,
  ThemeToggle,
} from '@cullinos/ui';
import { CartSidebar, type PosCustomer, type PosOrderType } from '@/components/pos/CartSidebar';
import { CategoryTabs } from '@/components/pos/CategoryTabs';
import { HeldOrdersPanel } from '@/components/pos/HeldOrdersPanel';
import { ItemGrid, type GridItem } from '@/components/pos/ItemGrid';
import { KeyboardHints } from '@/components/pos/KeyboardHints';
import { SearchBar } from '@/components/pos/SearchBar';
import {
  CULLINOS_BRAND,
  customersApi,
  feedbackApi,
  isRouteMissing,
  loyaltyApi,
  apiPublicOrigin,
  menuApi,
  ordersApi,
  orgProfileApi,
  outletsApi,
  paymentsApi,
  posApi,
  tablesApi,
  type OutletMenuItem,
} from '@/lib/api';
import { printReceipt, type PrintableOrder } from '@/lib/printHelper';
import { openRazorpayCheckout } from '@/lib/razorpay-checkout';
import { openCashfreeCheckout } from '@/lib/cashfree-checkout';
import { changeDue, formatRupeeChip } from '@/lib/cashTender';
import { syncWithRetry } from '@/lib/cashSync';
import { formatMoney, generateIdempotencyKey } from '@/lib/format';
import { choiceFromSelection, itemHasChoices, resolveItemTap } from '@/lib/itemChoices';
import { resolveMenuImageUrl } from '@/lib/menuImage';
import {
  loadItemChoice,
  loadOrderType,
  loadShowPhotos,
  loadTableId,
  saveItemChoice,
  saveOrderType,
  saveShowPhotos,
  saveTableId,
} from '@/lib/posPrefs';
import { useAuthStore } from '@/stores/auth';
import { toOrderItems, useCartStore } from '@/stores/cart';
import { useHeldOrdersStore, type HeldOrder } from '@/stores/heldOrders';

const RECENT_KEY = 'cullinos.pos.recentItemIds';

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

function pushRecentId(id: string) {
  const next = [id, ...loadRecentIds().filter((x) => x !== id)].slice(0, 8);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}

export function PosPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const outletId = useAuthStore((s) => s.selectedOutletId);
  const setSelectedOutlet = useAuthStore((s) => s.setSelectedOutlet);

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
  const [statusMessage, setStatusMessage] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [linkedCustomer, setLinkedCustomer] = useState<PosCustomer | null>(null);
  const [orderType, setOrderType] = useState<PosOrderType>(() => loadOrderType() ?? 'takeaway');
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
  const [ebillOrderId, setEbillOrderId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentIds());
  const [showPhotos, setShowPhotos] = useState(() => loadShowPhotos());
  const [tableId, setTableId] = useState<string | null>(null);
  const [optionsInitial, setOptionsInitial] = useState<{
    variantId?: string;
    modifierIds?: string[];
  } | null>(null);
  const [syncNote, setSyncNote] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [lastBill, setLastBill] = useState<PrintableOrder | null>(null);
  const handleAddItemRef = useRef<(item: { id: string; name: string; price: number }) => void>(
    () => {},
  );
  const redeemAppliedOrderId = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [optionsItem, setOptionsItem] = useState<ItemOptionsItem | null>(null);
  const failedCash = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [lines]);

  const outletsQuery = useQuery({
    queryKey: ['outlets'],
    queryFn: outletsApi.list,
  });

  const selectedOutlet = outletsQuery.data?.find((o) => o.id === outletId);
  const counterMode =
    selectedOutlet?.operatingMode === 'counter' || selectedOutlet?.operatingMode === 'hybrid';

  const orgQuery = useQuery({
    queryKey: ['organizations', 'current'],
    queryFn: orgProfileApi.current,
    staleTime: 5 * 60_000,
  });
  const orgSettingsQuery = useQuery({
    queryKey: ['organizations', 'settings'],
    queryFn: orgProfileApi.settings,
    staleTime: 5 * 60_000,
  });
  const orgBusinessType = isBusinessType(orgQuery.data?.businessType)
    ? orgQuery.data.businessType
    : null;
  const orderTypeOptions = useMemo(
    () => getPosOrderTypes(orgBusinessType, orgSettingsQuery.data?.settings),
    [orgBusinessType, orgSettingsQuery.data?.settings],
  );
  useEffect(() => {
    if (!orderTypeOptions.length) return;
    if (!orderTypeOptions.includes(orderType)) {
      setOrderType(orderTypeOptions[0]);
      return;
    }
    saveOrderType(orderType);
  }, [orderTypeOptions, orderType]);

  useEffect(() => {
    if (!outletId) return;
    setTableId(loadTableId(outletId));
  }, [outletId]);

  const menuQuery = useQuery({
    queryKey: ['menu', outletId],
    queryFn: () => menuApi.getOutletMenu(outletId!),
    enabled: Boolean(outletId),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const tablesQuery = useQuery({
    queryKey: ['tables', outletId],
    queryFn: () => tablesApi.list(outletId!),
    enabled: Boolean(outletId),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!outletId || !tableId) return;
    const tables = tablesQuery.data;
    if (!tables) return;
    if (!tables.some((table) => table.id === tableId)) {
      setTableId(null);
      saveTableId(outletId, null);
    }
  }, [outletId, tableId, tablesQuery.data]);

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
      ? 'UPI/card is off: ask an admin to connect Razorpay or Cashfree in Settings → Payments.'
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

  const openShiftMutation = useMutation({
    mutationFn: () => posApi.openShift(outletId!, 0),
    onSuccess: () => {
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

  const ebillMutation = useMutation({
    mutationFn: (channel: 'email' | 'sms') => {
      if (!ebillOrderId) throw new Error('No order');
      return ordersApi.sendEbill(ebillOrderId, channel);
    },
    onSuccess: (_data, channel) => {
      setStatusMessage(`E-bill sent via ${channel}`);
      setEbillOrderId(null);
    },
    onError: (err) =>
      setStatusMessage(err instanceof Error ? err.message : 'E-bill failed'),
  });

  useEffect(() => {
    if (!outletId && outletsQuery.data?.length) {
      setSelectedOutlet(outletsQuery.data[0].id);
    }
  }, [outletId, outletsQuery.data, setSelectedOutlet]);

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
          Boolean(k.item?.isAvailable),
      );
  }, [menuQuery.data?.items, selectedOutlet?.posQuickKeys]);

  const recentItems = useMemo(() => {
    const items = menuQuery.data?.items ?? [];
    return recentIds
      .map((id) => items.find((i) => i.id === id && i.isAvailable))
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
      type: orderType,
      tableId: tableId || undefined,
      customerId: linkedCustomer?.id,
      customerName: customerName || linkedCustomer?.name || undefined,
      tipAmount: tipAmount || undefined,
      notes: counterMode ? `Counter order · ${COUNTER_ORDER_LABELS[orderType]}` : undefined,
      ...(orderType === 'delivery'
        ? {
            deliveryAddress: deliveryAddress.trim() || undefined,
            deliveryPincode: deliveryPincode.trim() || undefined,
          }
        : {}),
    };
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      throw new Error('Enter a delivery address');
    }
    try {
      return await posApi.quickOrder(payload, key);
    } catch (err) {
      // A delivery order must not silently fall back to a plain takeaway ticket.
      if (orderType === 'delivery') throw err;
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
    tableId,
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
        items?: Array<{
          name: string;
          quantity: number;
          unitPrice: number;
          notes?: string | null;
        }>;
      },
      method: string,
      opts: { fromCart: boolean; printKot?: boolean },
    ) => {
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
      if (order.id) setEbillOrderId(order.id);

      // API amounts are paise; the print template renders rupees.
      const toRupees = (paise: number) => paise / 100;
      void (async () => {
        // The create response predates discounts, redemptions and payments; print the settled bill.
        const latest = order.id ? await ordersApi.get(order.id).catch(() => null) : null;
        const bill = latest ?? order;
        const printable: PrintableOrder = {
          orderNumber: bill.orderNumber,
          customerName: bill.customerName,
          notes: bill.notes,
          subtotal: toRupees(bill.subtotal ?? 0),
          taxTotal: toRupees(latest?.taxTotal ?? order.taxTotal ?? 0),
          discountTotal: toRupees(latest?.discountTotal ?? 0),
          tipAmount: toRupees(latest?.tipAmount ?? 0),
          total: toRupees(bill.totalAmount ?? 0),
          items: (bill.items ?? []).map((item) => ({
            name: item.name,
            quantity: item.quantity,
            unitPrice: toRupees(item.unitPrice),
            notes: item.notes,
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
        setLastBill(printable);
        if (opts.fromCart || opts.printKot) {
          await printReceipt('kot', printable, { outletId: outletId ?? undefined }).catch(
            () => undefined,
          );
        }
        await printReceipt('receipt', printable, { outletId: outletId ?? undefined }).catch(
          () => undefined,
        );
      })();
    },
    [clearCart, outletId, queryClient, resetCustomer],
  );

  const loyaltySettingsQuery = useQuery({
    queryKey: ['loyalty', 'settings'],
    queryFn: loyaltyApi.getSettings,
    enabled: Boolean(linkedCustomer),
  });

  const payable = useMemo(() => {
    const byId = new Map((menuQuery.data?.items ?? []).map((item) => [item.id, item]));
    const result = calculateMixedGst(
      lines.map((line) => {
        const menu = byId.get(line.menuItemId);
        return {
          amountPaise: line.unitPrice * line.quantity,
          rates: menu?.taxRates ?? [],
          isInclusive: menu?.taxInclusive ?? false,
        };
      }),
      false,
    );
    const subtotalPaise = Math.round(result.subtotal * 100);
    const taxPaise = Math.round(result.taxTotal * 100);
    const tipPaise = tipAmount ? Math.round(tipAmount * 100) : 0;
    const loyaltyPaise =
      redeemPoints > 0 && loyaltySettingsQuery.data
        ? Math.round(redeemPoints * loyaltySettingsQuery.data.redemptionValue * 100)
        : 0;
    const manualPaise = Math.round((manualDiscount || 0) * 100);
    return {
      subtotalPaise,
      taxPaise,
      duePaise: Math.max(0, subtotalPaise + taxPaise + tipPaise - loyaltyPaise - manualPaise),
    };
  }, [lines, menuQuery.data?.items, tipAmount, redeemPoints, loyaltySettingsQuery.data, manualDiscount]);

  const checkoutMutation = useMutation({
    mutationFn: async (input: {
      tender: 'cash' | 'online';
      orderId?: string;
      orderNumber?: string;
      partial?: boolean;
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
        const cashResult = await paymentsApi.payCash(
          order.id,
          input.partial ? partialCashAmount : undefined,
        );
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
        input.partial && partialCashAmount != null && partialCashAmount > 0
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
        order = await posApi.quickOrder(
          {
            outletId,
            items,
            autoConfirm: false,
            type: orderType,
            tableId: tableId || undefined,
          },
          key,
        );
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
      const matches = await customersApi.search(local);
      const exact = matches.find((c) => c.phone?.replace(/\D/g, '').slice(-10) === local);
      if (exact) return exact;
      const name = customerName.trim() || `Guest ${local.slice(-4)}`;
      return customersApi.create({ name, phone: q });
    },
    onSuccess: (customer) => {
      setLinkedCustomer(customer);
      if (customer.name) setCustomerName(customer.name);
      setRedeemPoints(0);
      setStatusMessage(
        `${customer.name} · ${customer.loyaltyPoints} loyalty points`,
      );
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
      setLinkedCustomer((c) =>
        c ? { ...c, loyaltyPoints: result.remainingPoints } : c,
      );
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
        setStatusMessage(`Resumed ${held.orderNumber} — take payment`);
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : 'Resume failed');
      }
    },
    [lines.length, removeHeld, unpaidOrder],
  );

  const handleCash = useCallback((tenderRupees?: number) => {
    if (!hasOpenShift) {
      setStatusMessage('Open a cashier shift before taking cash');
      return;
    }
    const snapshot = useCartStore.getState().lines;
    if (snapshot.length === 0) {
      if (unpaidOrder && !checkoutMutation.isPending) {
        checkoutMutation.mutate({
          tender: 'cash',
          orderId: unpaidOrder.id,
          orderNumber: unpaidOrder.orderNumber,
        });
      }
      return;
    }
    if (!outletId) return;
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      setStatusMessage('Add a delivery address, or switch the order type');
      return;
    }

    const dueRupees = payable.duePaise / 100;
    const tender =
      tenderRupees != null && tenderRupees + 0.001 >= dueRupees ? tenderRupees : dueRupees;
    const change = changeDue(tender, dueRupees);
    const idempotencyKey = generateIdempotencyKey();
    const coupon = couponCode.trim();
    const discount = manualDiscount;
    const points = redeemPoints;
    const customer = linkedCustomer;
    const address = deliveryAddress.trim();
    const pincode = deliveryPincode.trim();
    const payload = {
      outletId,
      items: toOrderItems(snapshot),
      autoConfirm: true,
      type: orderType,
      tableId: tableId || undefined,
      customerId: customer?.id,
      customerName: customerName || customer?.name || undefined,
      tipAmount: tipAmount || undefined,
      notes: counterMode ? `Counter order · ${COUNTER_ORDER_LABELS[orderType]}` : undefined,
      ...(orderType === 'delivery'
        ? { deliveryAddress: address || undefined, deliveryPincode: pincode || undefined }
        : {}),
      couponCode: coupon || undefined,
      discountAmount: discount > 0 ? discount : undefined,
    };

    useCartStore.getState().clear();
    resetCustomer();
    setCouponCode('');
    setManualDiscount(0);
    setPartialCashAmount(undefined);
    idempotencyKeyRef.current = null;
    const changeLabel = change > 0 ? ` · change ₹${formatRupeeChip(change)}` : '';
    setStatusMessage(`Placed · cash ₹${formatRupeeChip(tender)}${changeLabel}`);
    setSyncNote('');

    const job = async () => {
      const order = await syncWithRetry(async () => {
        if (points > 0 && customer) {
          const created = await posApi.quickOrder(
            { ...payload, couponCode: undefined, discountAmount: undefined },
            idempotencyKey,
          );
          await loyaltyApi.redeem(customer.id, points, created.id);
          if (discount > 0 || coupon) {
            await ordersApi.applyDiscount(created.id, {
              couponCode: coupon || undefined,
              discountAmount: discount > 0 ? discount : undefined,
              reason: discount > 0 ? 'POS manual discount' : undefined,
            });
          }
          await paymentsApi.payCash(created.id);
          return created;
        }
        return posApi.quickOrder({ ...payload, settleCash: true }, idempotencyKey);
      });
      failedCash.current = null;
      setSyncNote('');
      finishPaid(order, change > 0 ? `Cash · change ₹${formatRupeeChip(change)}` : 'Cash', {
        fromCart: false,
        printKot: true,
      });
    };

    failedCash.current = job;
    void job().catch((err) => {
      const message = err instanceof Error ? err.message : 'Order not synced';
      setSyncNote(message);
      setStatusMessage(`Not synced · ${message}`);
    });
  }, [
    hasOpenShift,
    unpaidOrder,
    checkoutMutation,
    outletId,
    orderType,
    deliveryAddress,
    payable.duePaise,
    couponCode,
    manualDiscount,
    redeemPoints,
    linkedCustomer,
    deliveryPincode,
    customerName,
    tipAmount,
    tableId,
    counterMode,
    resetCustomer,
    finishPaid,
  ]);

  const handlePartialCash = useCallback(() => {
    if (!hasOpenShift) {
      setStatusMessage('Open a cashier shift before taking cash');
      return;
    }
    if (!checkoutMutation.isPending && (lines.length > 0 || unpaidOrder)) {
      checkoutMutation.mutate({
        tender: 'cash',
        partial: true,
        ...(unpaidOrder && lines.length === 0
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
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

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

      if (isInput && e.key !== 'Escape') return;

      if (e.key === 'Enter' && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        handleCash();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        handleHold();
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

  function handleLogout() {
    logout();
    navigate('/login');
  }

  function rememberAndAdd(item: OutletMenuItem, selection: {
    menuItemId: string;
    name: string;
    unitPrice: number;
    variantId?: string;
    modifiers: Array<{ modifierId: string; name: string; price: number }>;
  }) {
    saveItemChoice(item.id, choiceFromSelection({ ...selection, menuItemId: item.id }));
    addItem({
      id: item.id,
      name: selection.name,
      price: selection.unitPrice,
      variantId: selection.variantId,
      modifiers: selection.modifiers,
    });
    setRecentIds(pushRecentId(item.id));
    setStatusMessage(`Added ${selection.name}`);
  }

  function handleAddItem(item: { id: string; name: string; price: number }) {
    const full = menuQuery.data?.items.find((i) => i.id === item.id);
    if (!full || !full.isAvailable) return;
    const tap = resolveItemTap(full, loadItemChoice(full.id));
    if (tap.needsModal) {
      const remembered = loadItemChoice(full.id);
      setOptionsInitial(remembered);
      setOptionsItem(full);
      return;
    }
    rememberAndAdd(full, tap.selection);
  }

  function handleCustomize(item: GridItem) {
    const full = menuQuery.data?.items.find((i) => i.id === item.id);
    if (!full?.isAvailable) return;
    setOptionsInitial(loadItemChoice(full.id));
    setOptionsItem(full);
  }
  handleAddItemRef.current = handleAddItem;

  function handleSearchSubmit(value: string) {
    const items = (menuQuery.data?.items ?? []).filter((i) => i.isAvailable);
    const match =
      findItemByShortCode(items, value) ?? (filteredItems.length === 1 ? filteredItems[0] : undefined);
    if (!match) {
      if (value.trim()) setStatusMessage(`No item with code “${value.trim()}”`);
      return;
    }
    handleAddItem(match);
    setSearch('');
  }

  function handleOptionsConfirm(selection: ItemOptionsSelection) {
    const full = menuQuery.data?.items.find((i) => i.id === selection.menuItemId);
    if (full) {
      rememberAndAdd(full, {
        menuItemId: selection.menuItemId,
        name: selection.name,
        unitPrice: selection.unitPrice,
        variantId: selection.variantId,
        modifiers: selection.modifiers,
      });
    }
    setOptionsItem(null);
    setOptionsInitial(null);
  }

  const emptyMenu = !menuQuery.isLoading && (menuQuery.data?.items?.length ?? 0) === 0;

  const itemCount = lines.reduce((n, line) => n + line.quantity, 0);
  const menuImageById = new Map(
    (menuQuery.data?.items ?? []).map((item) => [
      item.id,
      resolveMenuImageUrl(item.imageUrl, apiPublicOrigin()),
    ]),
  );
  const initials =
    `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || 'U';

  return (
    <div className="pos-theme flex h-[100dvh] flex-col bg-bg-primary text-text-primary">
      <header className="flex shrink-0 items-center gap-2 border-b border-line bg-bg-card px-3 py-2 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary font-display text-lg font-extrabold text-on-brand shadow-sm">
            C
          </div>
          <div className="hidden min-w-0 sm:block">
            <p className="font-display text-sm font-extrabold leading-tight tracking-tight">
              {CULLINOS_BRAND.name}
            </p>
            <select
              value={outletId ?? ''}
              onChange={(e) => setSelectedOutlet(e.target.value || null)}
              aria-label="Outlet"
              className="-ml-1 max-w-[12rem] truncate rounded bg-transparent px-1 text-xs font-medium text-text-secondary outline-none hover:text-text-primary focus:ring-2 focus:ring-brand-primary/30"
            >
              {(outletsQuery.data ?? []).map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="hidden min-w-0 flex-1 lg:block lg:max-w-xl lg:px-2">
          <SearchBar ref={searchRef} value={search} onChange={setSearch} onSubmit={handleSearchSubmit} />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {outletId ? (
            hasOpenShift ? (
              <div className="flex h-10 items-center gap-2 rounded-xl border border-status-success/30 bg-status-success/10 pl-3 pr-1 text-xs font-semibold text-status-success">
                <span className="h-2 w-2 rounded-full bg-status-success" />
                <span className="hidden lg:inline">
                  Shift open
                  {openShift?.openedAt
                    ? ` · ${new Date(openShift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </span>
                <button
                  type="button"
                  disabled={closeShiftMutation.isPending}
                  onClick={() => closeShiftMutation.mutate()}
                  className="h-8 rounded-lg px-2 text-text-secondary hover:bg-bg-card hover:text-status-error"
                >
                  {closeShiftMutation.isPending ? 'Closing…' : 'Close'}
                </button>
              </div>
            ) : (
              <div className="flex h-10 items-center gap-2 rounded-xl border border-status-warning/40 bg-status-warning/10 pl-3 pr-1 text-xs font-semibold text-status-warning">
                <span className="h-2 w-2 rounded-full bg-status-warning" />
                <span className="hidden lg:inline">Shift closed</span>
                <button
                  type="button"
                  disabled={openShiftMutation.isPending}
                  onClick={() => openShiftMutation.mutate()}
                  className="h-8 rounded-lg bg-brand-primary px-2.5 text-on-brand"
                >
                  {openShiftMutation.isPending ? 'Opening…' : 'Open shift'}
                </button>
              </div>
            )
          ) : null}
          <div className="relative">
            <HeldOrdersPanel
              orders={heldOrders}
              onResume={resumeHeld}
              onDismiss={removeHeld}
              open={heldPanelOpen}
              onToggle={() => setHeldPanelOpen((v) => !v)}
            />
          </div>
          <button
            type="button"
            disabled={!lastBill}
            onClick={() => {
              if (!lastBill) return;
              void printReceipt('receipt', lastBill, { outletId: outletId ?? undefined }).catch(() =>
                setStatusMessage('Could not reach the printer'),
              );
            }}
            title={lastBill ? `Reprint bill #${lastBill.orderNumber}` : 'No bill printed yet'}
            aria-label="Reprint last bill"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-card text-text-secondary shadow-sm transition hover:text-text-primary disabled:opacity-40"
          >
            <Printer aria-hidden="true" className="h-4 w-4" />
          </button>
          <div
            role="radiogroup"
            aria-label="Menu view"
            className="hidden h-10 items-center rounded-xl border border-line bg-bg-card p-0.5 shadow-sm sm:flex"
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
          <ThemeToggle className="shrink-0" />
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((v) => !v)}
              className="flex h-10 items-center gap-2 rounded-xl border border-line bg-bg-card pl-1 pr-1 shadow-sm sm:pr-3"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-text-primary text-xs font-bold text-bg-card">
                {initials}
              </span>
              <span className="hidden text-left text-xs leading-tight xl:block">
                <span className="block font-semibold">
                  {user?.firstName} {user?.lastName}
                </span>
                <span className="block text-text-muted">Cashier</span>
              </span>
            </button>
            {profileOpen ? (
              <div
                role="menu"
                className="absolute right-0 top-full z-30 mt-2 w-56 rounded-2xl border border-line bg-bg-card p-1.5 shadow-xl"
              >
                <div className="px-3 py-2">
                  <p className="text-sm font-semibold">
                    {user?.firstName} {user?.lastName}
                  </p>
                  <p className="truncate text-xs text-text-muted">{selectedOutlet?.name ?? 'No outlet'}</p>
                </div>
                <div className="px-3 pb-2 sm:hidden">
                  <select
                    value={outletId ?? ''}
                    onChange={(e) => setSelectedOutlet(e.target.value || null)}
                    aria-label="Outlet"
                    className="h-10 w-full rounded-lg border border-line bg-bg-card px-2 text-sm"
                  >
                    {(outletsQuery.data ?? []).map((outlet) => (
                      <option key={outlet.id} value={outlet.id}>
                        {outlet.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm text-status-error hover:bg-status-error/10"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="border-b border-line bg-bg-card px-3 py-2 lg:hidden">
        <SearchBar ref={searchRef} value={search} onChange={setSearch} onSubmit={handleSearchSubmit} />
      </div>

      {statusMessage || syncNote ? (
        <div
          role="status"
          className="flex shrink-0 items-center justify-center gap-3 border-b border-brand-primary/30 bg-brand-primary/15 px-4 py-2 text-center text-sm font-medium text-brand-ink"
        >
          <span>{statusMessage || syncNote}</span>
          {syncNote ? (
            <button
              type="button"
              onClick={() => {
                const retry = failedCash.current;
                if (!retry) return;
                setSyncNote('');
                setStatusMessage('Syncing order…');
                void retry().catch((err) => {
                  const message = err instanceof Error ? err.message : 'Order not synced';
                  setSyncNote(message);
                  setStatusMessage(`Not synced · ${message}`);
                });
              }}
              className="rounded-lg border border-brand-primary px-3 py-1 text-xs font-semibold"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {ebillOrderId ? (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-line bg-bg-card px-4 py-2 text-sm">
          <span className="text-text-secondary">Send e-bill?</span>
          <button
            type="button"
            disabled={ebillMutation.isPending}
            onClick={() => ebillMutation.mutate('sms')}
            className="h-9 rounded-lg border border-line px-3 text-xs font-semibold"
          >
            SMS
          </button>
          <button
            type="button"
            disabled={ebillMutation.isPending}
            onClick={() => ebillMutation.mutate('email')}
            className="h-9 rounded-lg border border-line px-3 text-xs font-semibold"
          >
            Email
          </button>
          <button
            type="button"
            onClick={() => setEbillOrderId(null)}
            className="h-9 rounded-lg px-2 text-xs text-text-muted"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-row gap-3 p-3">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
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
                <section className="flex items-center gap-2 overflow-x-auto pb-1" aria-label="Quick keys">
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
                <section className="flex items-center gap-2 overflow-x-auto pb-1" aria-label="Recent items">
                  <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Recent
                  </span>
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
                </section>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto pb-20 lg:pb-1">
                <ItemGrid
                  items={filteredItems.map((item) => ({
                    id: item.id,
                    name: item.name,
                    price: item.price,
                    regularPrice: item.regularPrice,
                    isAvailable: item.isAvailable,
                    imageUrl: menuImageById.get(item.id),
                    isVeg: item.isVeg,
                    categoryId: item.categoryId,
                    customizable: itemHasChoices(item),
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

        <div
          className={`${
            cartOpen ? 'fixed inset-0 z-40 flex justify-end bg-scrim p-2' : 'hidden'
          } lg:static lg:z-auto lg:flex lg:w-[24rem] lg:shrink-0 lg:bg-transparent lg:p-0 xl:w-[26rem]`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
        >
          <div className="flex h-full min-h-0 w-full max-w-[26rem] flex-col">
            <CartSidebar
              onCash={handleCash}
              onPartialCash={handlePartialCash}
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
              onTipChange={setTipAmount}
              couponCode={couponCode}
              onCouponCodeChange={setCouponCode}
              manualDiscount={manualDiscount}
              onManualDiscountChange={setManualDiscount}
              partialCashAmount={partialCashAmount}
              onPartialCashAmountChange={setPartialCashAmount}
              duePaise={payable.duePaise}
              taxPaise={payable.taxPaise}
              subtotalPaise={payable.subtotalPaise}
              lineImage={(id) => menuImageById.get(id)}
              onBack={cartOpen ? () => setCartOpen(false) : undefined}
              tables={(tablesQuery.data ?? []).map((table) => ({ id: table.id, name: table.name }))}
              tableId={tableId}
              onTableIdChange={(id) => {
                setTableId(id);
                if (outletId) saveTableId(outletId, id);
              }}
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
      </div>

      {!cartOpen ? (
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="fixed bottom-3 left-32 right-3 z-30 flex h-14 items-center justify-between rounded-2xl bg-brand-primary px-5 font-bold text-on-brand shadow-lg lg:hidden"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag aria-hidden="true" className="h-5 w-5" />
            View order · {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </span>
          <span className="font-mono">{formatMoney(payable.duePaise)}</span>
        </button>
      ) : null}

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
