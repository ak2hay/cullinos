import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PhoneField } from '@cullinos/ui';
import { formatMoney, formatMoneyExact } from '@/lib/format';
import { useCartStore } from './cartStore';
import { CartLineNote } from './CartLineNote';

interface UnpaidTicket {
  id: string;
  orderNumber: string;
}

export type PosOrderType = 'takeaway' | 'dine_in' | 'delivery';

const ORDER_TYPE_LABELS: Record<PosOrderType, string> = {
  takeaway: 'Pickup',
  dine_in: 'Eat in',
  delivery: 'Delivery',
};

export interface PosCustomer {
  id: string;
  name: string;
  phone: string | null;
  loyaltyPoints: number;
}

interface CartSidebarProps {
  onCash: () => void;
  onOnline: () => void;
  cashDisabled?: boolean;
  /** When set, UPI/card tender is unavailable (e.g. no gateway configured). */
  onlineDisabledReason?: string | null;
  unpaidOrder?: UnpaidTicket | null;
  unpaidBalance?: { total: number; remaining: number; paid: number } | null;
  splitItems?: Array<{ id: string; name: string; quantity: number }>;
  splitSelectedIds?: string[];
  onToggleSplitItem?: (id: string) => void;
  onSplit?: () => void;
  splitLoading?: boolean;
  onRetryUnpaidCash?: () => void;
  onRetryUnpaidOnline?: () => void;
  onHold: () => void;
  onClear: () => void;
  checkoutLoading: boolean;
  holdLoading: boolean;
  counterMode?: boolean;
  customerName?: string;
  onCustomerNameChange?: (name: string) => void;
  customerPhone?: string;
  onCustomerPhoneChange?: (phone: string) => void;
  onLookupCustomer?: () => void;
  customerLookupLoading?: boolean;
  linkedCustomer?: PosCustomer | null;
  onClearCustomer?: () => void;
  orderType?: PosOrderType;
  onOrderTypeChange?: (type: PosOrderType) => void;
  orderTypeOptions?: PosOrderType[];
  deliveryAddress?: string;
  onDeliveryAddressChange?: (value: string) => void;
  deliveryPincode?: string;
  onDeliveryPincodeChange?: (value: string) => void;
  tipAmount?: number;
  /** Cart total incl. GST, from cartTax(). Paise. */
  bill?: { totalPaise: number; addedTaxPaise: number; includedTaxPaise: number };
  onTipChange?: (tip: number) => void;
  rewards?: Array<{ id: string; name: string; pointsCost: number; affordable: boolean }>;
  onRedeemReward?: (rewardId: string) => void;
  redeemRewardLoading?: boolean;
  redeemPoints?: number;
  onRedeemPointsChange?: (points: number) => void;
  loyaltySettings?: { minRedeem: number; redemptionValue: number } | null;
  couponCode?: string;
  onCouponCodeChange?: (code: string) => void;
  manualDiscount?: number;
  onManualDiscountChange?: (amount: number) => void;
  partialCashAmount?: number;
  onPartialCashAmountChange?: (amount: number | undefined) => void;
  onBack?: () => void;
}

export function CartSidebar({
  onCash,
  onOnline,
  cashDisabled = false,
  onlineDisabledReason = null,
  unpaidOrder,
  unpaidBalance = null,
  splitItems = [],
  splitSelectedIds = [],
  onToggleSplitItem,
  onSplit,
  splitLoading = false,
  onRetryUnpaidCash,
  onRetryUnpaidOnline,
  onHold,
  onClear,
  checkoutLoading,
  holdLoading,
  counterMode = false,
  customerName = '',
  onCustomerNameChange,
  customerPhone = '',
  onCustomerPhoneChange,
  onLookupCustomer,
  customerLookupLoading,
  linkedCustomer,
  onClearCustomer,
  orderType = 'takeaway',
  onOrderTypeChange,
  orderTypeOptions = ['takeaway', 'dine_in'],
  deliveryAddress = '',
  onDeliveryAddressChange,
  deliveryPincode = '',
  onDeliveryPincodeChange,
  tipAmount = 0,
  bill,
  onTipChange,
  rewards = [],
  onRedeemReward,
  redeemRewardLoading,
  redeemPoints = 0,
  onRedeemPointsChange,
  loyaltySettings = null,
  couponCode = '',
  onCouponCodeChange,
  manualDiscount = 0,
  onManualDiscountChange,
  partialCashAmount,
  onPartialCashAmountChange,
  onBack,
}: CartSidebarProps) {
  const { t } = useTranslation();
  const lines = useCartStore((s) => s.lines);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const setLineNote = useCartStore((s) => s.setLineNote);
  const subtotal = useCartStore((s) => s.subtotal());
  const itemCount = useCartStore((s) => s.itemCount());
  const [tenderOpen, setTenderOpen] = useState(false);
  const [cashGiven, setCashGiven] = useState('');
  const canCharge = lines.length > 0 && !checkoutLoading;
  const tipPaise = tipAmount ? tipAmount * 100 : 0;
  const discountPaise =
    redeemPoints > 0 && loyaltySettings
      ? Math.round(redeemPoints * loyaltySettings.redemptionValue * 100)
      : 0;
  const duePaise = Math.max(0, (bill?.totalPaise ?? subtotal) + tipPaise - discountPaise);
  const owedPaise = unpaidBalance ? Math.round(unpaidBalance.remaining * 100) : duePaise;
  const givenPaise = Math.round((Number(cashGiven) || 0) * 100);

  return (
    <aside className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden border-t border-line-subtle bg-bg-secondary lg:w-[22rem] lg:flex-none lg:border-l lg:border-t-0">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line-subtle px-3 py-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-line px-3 text-sm font-medium text-text-secondary active:scale-95 lg:hidden"
            aria-label="Back to menu"
          >
            <span aria-hidden="true">←</span> Menu
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">
            {t('pos.currentOrder')}
            <span className="ml-2 text-xs font-normal text-text-muted">
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
          </h2>
        </div>
        {itemCount > 0 ? (
          <span className="rounded-full bg-brand-primary/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-primary">
            {formatMoney(duePaise)}
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 py-2">
        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-bg-primary/40 px-4 py-6 text-center">
            <p className="text-sm font-medium text-text-secondary">{t('pos.cartEmpty')}</p>
            <p className="text-xs text-text-muted">{t('pos.cartEmptyHint')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-line-subtle overflow-hidden rounded-lg border border-line-subtle bg-bg-card/90">
            {lines.map((line) => (
              <li key={line.lineId} className="px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium leading-tight" title={line.name}>
                      {line.name}
                    </p>
                    <CartLineNote
                      notes={line.notes}
                      onSave={(notes) => setLineNote(line.lineId, notes)}
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQuantity(line.lineId, line.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-bg-elevated text-sm font-bold active:scale-95"
                      aria-label="Decrease quantity"
                    >
                      −
                    </button>
                    <span className="min-w-[1.5rem] text-center font-mono text-sm">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(line.lineId, line.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-primary/20 text-sm font-bold text-brand-primary active:scale-95"
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                  <span className="w-16 shrink-0 text-right font-mono text-xs text-brand-primary">
                    {formatMoney(line.unitPrice * line.quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(line.lineId)}
                    className="shrink-0 px-1 text-xs text-text-muted hover:text-status-error"
                    aria-label="Remove item"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {counterMode ? (
          <div className="space-y-2">
            <div className="space-y-2">
              <PhoneField
                label="Phone (loyalty)"
                value={customerPhone}
                onChange={(phone) => onCustomerPhoneChange?.(phone)}
              />
              <button
                type="button"
                disabled={customerLookupLoading || !customerPhone.trim()}
                onClick={onLookupCustomer}
                className="w-full shrink-0 rounded-xl border border-line bg-bg-elevated px-3 py-2.5 text-sm font-medium disabled:opacity-40"
              >
                {customerLookupLoading ? '…' : 'Find'}
              </button>
            </div>
            {linkedCustomer ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl border border-brand-primary/30 bg-brand-primary/10 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{linkedCustomer.name}</p>
                    <p className="text-xs text-brand-primary">
                      {linkedCustomer.loyaltyPoints} pts wallet
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearCustomer}
                    className="text-xs text-text-muted hover:text-text-primary"
                  >
                    Clear
                  </button>
                </div>

                {/* Loyalty redeem — always visible when a customer is linked */}
                <div className="rounded-xl border border-line bg-bg-primary/60 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-text-secondary">Redeem loyalty points</p>
                    {loyaltySettings ? (
                      <span className="text-[10px] text-text-muted">
                        min {loyaltySettings.minRedeem} pts
                      </span>
                    ) : null}
                  </div>
                  {linkedCustomer.loyaltyPoints > 0 ? (
                    <>
                      <input
                        type="number"
                        min={0}
                        max={linkedCustomer.loyaltyPoints}
                        value={redeemPoints || ''}
                        onChange={(e) =>
                          onRedeemPointsChange?.(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                        }
                        placeholder={`0 – ${linkedCustomer.loyaltyPoints} pts available`}
                        className="w-full rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm outline-none focus:border-brand-primary"
                      />
                      {redeemPoints > 0 && loyaltySettings ? (
                        <p className="text-xs text-text-muted">
                          ≈ ₹{(redeemPoints * loyaltySettings.redemptionValue).toFixed(0)} off ·
                          balance after: {linkedCustomer.loyaltyPoints - redeemPoints} pts
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-xs text-text-muted">
                      No points yet — will earn on this order
                    </p>
                  )}
                </div>

                {rewards.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-text-muted">Redeem rewards</p>
                    {rewards.map((reward) => (
                      <button
                        key={reward.id}
                        type="button"
                        disabled={!reward.affordable || redeemRewardLoading}
                        onClick={() => onRedeemReward?.(reward.id)}
                        className="flex w-full items-center justify-between rounded-lg border border-line bg-bg-elevated px-3 py-2 text-left text-xs disabled:opacity-40"
                      >
                        <span>{reward.name}</span>
                        <span className="font-mono text-brand-primary">{reward.pointsCost} pts</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="px-1 text-xs text-text-muted">Enter phone to redeem loyalty points</p>
            )}
            <input
              type="text"
              placeholder="Name on order"
              value={customerName}
              onChange={(e) => onCustomerNameChange?.(e.target.value)}
              className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
            />
            {orderTypeOptions.length > 1 ? (
              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `repeat(${orderTypeOptions.length}, minmax(0, 1fr))` }}
              >
                {orderTypeOptions.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onOrderTypeChange?.(type)}
                    className={`rounded-xl border px-2 py-3 text-sm font-semibold transition active:scale-[0.98] ${
                      orderType === type
                        ? 'border-brand-primary bg-brand-primary text-on-brand shadow-md shadow-brand-primary/20'
                        : 'border-line bg-bg-elevated text-text-secondary'
                    }`}
                  >
                    {ORDER_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            ) : null}
            {orderType === 'delivery' ? (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  placeholder="Delivery address"
                  value={deliveryAddress}
                  onChange={(e) => onDeliveryAddressChange?.(e.target.value)}
                  className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
                />
                <input
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Pincode"
                  value={deliveryPincode}
                  onChange={(e) => onDeliveryPincodeChange?.(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs text-text-muted">Tip (₹)</label>
              <input
                type="number"
                min={0}
                value={tipAmount || ''}
                onChange={(e) => onTipChange?.(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs text-text-muted">Coupon</label>
              <input
                value={couponCode}
                onChange={(e) => onCouponCodeChange?.(e.target.value)}
                placeholder="CODE"
                className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs text-text-muted">Discount (₹)</label>
              <input
                type="number"
                min={0}
                value={manualDiscount || ''}
                onChange={(e) => onManualDiscountChange?.(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs text-text-muted">Pay amount (₹)</label>
              <input
                type="number"
                min={0}
                value={partialCashAmount ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  onPartialCashAmountChange?.(v === '' ? undefined : Number(v) || 0);
                }}
                placeholder="Full"
                className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>
          </div>
        ) : null}

        {unpaidOrder ? (
          <div className="rounded-xl border border-status-warning/30 bg-status-warning/10 p-3 text-sm">
            <p className="font-medium">Order #{unpaidOrder.orderNumber} unpaid</p>
            {unpaidBalance ? (
              <p className="mt-1 font-mono text-xs text-text-secondary">
                Paid ₹{unpaidBalance.paid.toFixed(2)} · Remaining ₹
                {unpaidBalance.remaining.toFixed(2)} / ₹{unpaidBalance.total.toFixed(2)}
              </p>
            ) : null}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={checkoutLoading || cashDisabled}
                onClick={onRetryUnpaidCash}
                className="rounded-lg bg-brand-primary px-2 py-2 text-xs font-semibold text-on-brand disabled:opacity-40"
              >
                Cash remainder
              </button>
              <button
                type="button"
                disabled={checkoutLoading || Boolean(onlineDisabledReason)}
                title={onlineDisabledReason ?? undefined}
                onClick={onRetryUnpaidOnline}
                className="rounded-lg border border-line px-2 py-2 text-xs font-semibold disabled:opacity-40"
              >
                UPI remainder
              </button>
            </div>
            {splitItems.length > 1 ? (
              <div className="mt-3 space-y-2 border-t border-line pt-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                  Split bill
                </p>
                {splitItems.map((item) => (
                  <label key={item.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={splitSelectedIds.includes(item.id)}
                      onChange={() => onToggleSplitItem?.(item.id)}
                    />
                    <span>
                      {item.quantity}× {item.name}
                    </span>
                  </label>
                ))}
                <button
                  type="button"
                  disabled={splitLoading || splitSelectedIds.length === 0}
                  onClick={onSplit}
                  className="w-full rounded-lg border border-line px-2 py-2 text-xs font-semibold disabled:opacity-40"
                >
                  {splitLoading ? 'Splitting…' : 'Split selected items'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-line-subtle bg-bg-secondary p-2.5">
        {discountPaise > 0 ? (
          <div className="flex items-center justify-between text-sm text-text-muted">
            <span>{t('pos.loyaltyDiscount')}</span>
            <span className="font-mono">−{formatMoney(discountPaise)}</span>
          </div>
        ) : null}
        {!unpaidBalance && bill && bill.addedTaxPaise > 0 ? (
          <>
            <div className="flex items-center justify-between text-sm text-text-muted">
              <span>{t('pos.subtotal')}</span>
              <span className="font-mono">{formatMoneyExact(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-sm text-text-muted">
              <span>{t('pos.gst')}</span>
              <span className="font-mono">{formatMoneyExact(bill.addedTaxPaise)}</span>
            </div>
          </>
        ) : null}
        <div className="flex items-center justify-between text-lg">
          <span className="text-text-secondary">
            {unpaidBalance ? t('pos.remaining') : t('pos.total')}
          </span>
          <span className="font-mono font-semibold text-brand-primary">
            {unpaidBalance
              ? `₹${unpaidBalance.remaining.toFixed(2)}`
              : formatMoneyExact(duePaise)}
          </span>
        </div>

        <button
          type="button"
          disabled={!canCharge && !unpaidOrder}
          onClick={() => setTenderOpen(true)}
          className="h-11 w-full rounded-xl bg-brand-primary text-base font-bold text-on-brand shadow-lg shadow-brand-primary/20 transition active:scale-[0.98] disabled:opacity-40 disabled:shadow-none"
        >
          {checkoutLoading
            ? t('pos.processing')
            : unpaidOrder
              ? t('pos.payRemainder')
              : partialCashAmount
                ? t('pos.payAmount')
                : t('pos.payFull')}
        </button>

        {!unpaidBalance && bill && bill.includedTaxPaise > 0 ? (
          <p className="-mt-2 text-right text-xs text-text-muted">
            {t('pos.gstIncluded', { amount: formatMoneyExact(bill.includedTaxPaise) })}
          </p>
        ) : null}

        {tenderOpen && (canCharge || unpaidOrder) && !cashDisabled ? (
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0 text-text-muted">{t('pos.cashReceived')}</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                value={cashGiven}
                onChange={(e) => setCashGiven(e.target.value)}
                className="w-full rounded-xl border border-line bg-bg-primary px-3 py-2 text-right font-mono outline-none focus:border-brand-primary"
              />
            </label>
            {givenPaise > 0 && !partialCashAmount ? (
              <div
                className={`flex items-center justify-between text-sm font-semibold ${
                  givenPaise >= owedPaise ? 'text-status-success' : 'text-status-error'
                }`}
                aria-live="polite"
              >
                <span>{givenPaise >= owedPaise ? t('pos.change') : t('pos.cashShort')}</span>
                <span className="font-mono">{formatMoneyExact(Math.abs(givenPaise - owedPaise))}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {tenderOpen && (canCharge || unpaidOrder) ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={checkoutLoading || cashDisabled}
              onClick={() => {
                setTenderOpen(false);
                setCashGiven('');
                onCash();
              }}
              className="h-10 rounded-lg bg-brand-primary/20 text-sm font-medium text-brand-primary disabled:opacity-40"
            >
              {cashDisabled ? t('pos.cashOpenShift') : t('pos.cashEnter')}
            </button>
            <button
              type="button"
              disabled={checkoutLoading || Boolean(onlineDisabledReason)}
              title={onlineDisabledReason ?? undefined}
              onClick={() => {
                setTenderOpen(false);
                onOnline();
              }}
              className="h-10 rounded-lg border border-line text-sm font-medium disabled:opacity-40"
            >
              {t('pos.upiCard')}
            </button>
            {onlineDisabledReason ? (
              <p className="col-span-2 text-xs text-text-muted">{onlineDisabledReason}</p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={lines.length === 0 || holdLoading}
            onClick={onHold}
            className="h-9 rounded-lg border border-line bg-bg-elevated text-sm font-medium transition active:scale-[0.98] disabled:opacity-40"
          >
            {holdLoading ? t('pos.holding') : t('pos.hold')}
          </button>
          <button
            type="button"
            disabled={lines.length === 0}
            onClick={onClear}
            className="h-9 rounded-lg border border-line bg-bg-elevated text-sm font-medium text-status-error transition active:scale-[0.98] disabled:opacity-40"
          >
            Clear (Esc)
          </button>
        </div>
      </div>
    </aside>
  );
}
