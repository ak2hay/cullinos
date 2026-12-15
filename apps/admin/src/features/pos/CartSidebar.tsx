import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Banknote,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  RotateCcw,
  Trash2,
  UserRound,
} from 'lucide-react';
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
  /** Thumbnail for a cart line, by menu item id. */
  lineImage?: (menuItemId: string) => string | null | undefined;
  onBack?: () => void;
}

/** A second tap within 3s confirms a destructive action, so a stray tap never empties the order. */
function useArmed() {
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return {
    armed,
    confirm(key: string, action: () => void) {
      if (armed === key) {
        setArmed(null);
        action();
      } else {
        setArmed(key);
      }
    },
  };
}

const field =
  'w-full rounded-xl border border-line bg-bg-card px-3 py-2 text-sm outline-none transition focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20';

function SummaryRow({ label, value, discount }: { label: string; value: string; discount?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between text-sm ${
        discount ? 'text-status-success' : 'text-text-secondary'
      }`}
    >
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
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
  lineImage,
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
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { armed, confirm } = useArmed();
  const canCharge = lines.length > 0 && !checkoutLoading;
  const tipPaise = tipAmount ? tipAmount * 100 : 0;
  const discountPaise =
    redeemPoints > 0 && loyaltySettings
      ? Math.round(redeemPoints * loyaltySettings.redemptionValue * 100)
      : 0;
  const duePaise = Math.max(0, (bill?.totalPaise ?? subtotal) + tipPaise - discountPaise);
  const owedPaise = unpaidBalance ? Math.round(unpaidBalance.remaining * 100) : duePaise;
  const givenPaise = Math.round((Number(cashGiven) || 0) * 100);
  // Keep the panel open while it holds anything, so a value is never hidden but still applied.
  const showDetails =
    detailsOpen ||
    Boolean(
      linkedCustomer || customerName || tipAmount || couponCode || manualDiscount || partialCashAmount,
    );
  const atPayment = [
    manualDiscount > 0 ? `discount ₹${manualDiscount}` : null,
    couponCode.trim() ? `coupon ${couponCode.trim().toUpperCase()}` : null,
  ].filter(Boolean);

  return (
    <aside className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-bg-card shadow-md">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-3">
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
          <h2 className="text-base font-bold tracking-tight">{t('pos.currentOrder')}</h2>
          <p className="text-xs text-text-muted">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </p>
        </div>
        <button
          type="button"
          disabled={lines.length === 0}
          onClick={() => confirm('clear', onClear)}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold transition disabled:opacity-40 ${
            armed === 'clear'
              ? 'bg-status-error text-white'
              : 'text-brand-ink hover:bg-brand-primary/10'
          }`}
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          {armed === 'clear' ? 'Tap to clear' : 'New order'}
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
        {unpaidOrder ? (
          <div className="rounded-xl border border-status-info/30 bg-status-info/10 p-3 text-sm">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 font-semibold text-status-info">
                <span className="h-2 w-2 rounded-full bg-status-info" />
                Order in progress
              </p>
              <span className="font-mono text-xs font-bold text-status-info">
                #{unpaidOrder.orderNumber}
              </span>
            </div>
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
                className="h-10 rounded-lg bg-brand-primary px-2 text-xs font-semibold text-on-brand disabled:opacity-40"
              >
                Cash remainder
              </button>
              <button
                type="button"
                disabled={checkoutLoading || Boolean(onlineDisabledReason)}
                title={onlineDisabledReason ?? undefined}
                onClick={onRetryUnpaidOnline}
                className="h-10 rounded-lg border border-line bg-bg-card px-2 text-xs font-semibold disabled:opacity-40"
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
                  <label key={item.id} className="flex min-h-8 items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={splitSelectedIds.includes(item.id)}
                      onChange={() => onToggleSplitItem?.(item.id)}
                      className="h-4 w-4 accent-[var(--color-brand-primary)]"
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
                  className="h-10 w-full rounded-lg border border-line bg-bg-card px-2 text-xs font-semibold disabled:opacity-40"
                >
                  {splitLoading ? 'Splitting…' : 'Split selected items'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {counterMode && orderTypeOptions.length > 1 ? (
          <div
            role="radiogroup"
            aria-label="Order type"
            className="grid gap-1 rounded-xl bg-bg-elevated p-1"
            style={{ gridTemplateColumns: `repeat(${orderTypeOptions.length}, minmax(0, 1fr))` }}
          >
            {orderTypeOptions.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={orderType === type}
                onClick={() => onOrderTypeChange?.(type)}
                className={`h-10 rounded-lg text-sm font-semibold transition active:scale-[0.98] ${
                  orderType === type
                    ? 'bg-bg-card text-text-primary shadow-sm ring-1 ring-brand-primary/60'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {ORDER_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        ) : null}

        {counterMode && orderType === 'delivery' ? (
          <div className="space-y-2">
            <textarea
              rows={2}
              placeholder="Delivery address"
              value={deliveryAddress}
              onChange={(e) => onDeliveryAddressChange?.(e.target.value)}
              className={field}
            />
            <input
              inputMode="numeric"
              maxLength={6}
              placeholder="Pincode"
              value={deliveryPincode}
              onChange={(e) => onDeliveryPincodeChange?.(e.target.value.replace(/\D/g, ''))}
              className={field}
            />
          </div>
        ) : null}

        {lines.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-bg-elevated/50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-text-secondary">{t('pos.cartEmpty')}</p>
            <p className="text-xs text-text-muted">{t('pos.cartEmptyHint')}</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {lines.map((line) => {
              const image = lineImage?.(line.menuItemId);
              const removeArmed = armed === line.lineId;
              return (
                <li
                  key={line.lineId}
                  className="rounded-xl border border-line-subtle bg-bg-card p-2.5 shadow-sm"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-bg-elevated">
                      {image ? (
                        <img
                          src={image}
                          alt=""
                          width={44}
                          height={44}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-sm font-bold text-text-muted">
                          {line.name.trim()[0]?.toUpperCase() ?? '?'}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-tight" title={line.name}>
                        {line.name}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-text-muted">
                        {formatMoney(line.unitPrice)} each
                      </p>
                      <CartLineNote
                        notes={line.notes}
                        onSave={(notes) => setLineNote(line.lineId, notes)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => confirm(line.lineId, () => removeItem(line.lineId))}
                      className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                        removeArmed
                          ? 'bg-status-error text-white'
                          : 'text-text-muted hover:bg-status-error/10 hover:text-status-error'
                      }`}
                      aria-label={removeArmed ? `Confirm remove ${line.name}` : `Remove ${line.name}`}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      {removeArmed ? 'Remove?' : null}
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center rounded-lg border border-line">
                      <button
                        type="button"
                        disabled={line.quantity <= 1}
                        onClick={() => updateQuantity(line.lineId, line.quantity - 1)}
                        className="flex h-10 w-10 items-center justify-center rounded-l-lg active:bg-bg-elevated disabled:opacity-30"
                        aria-label="Decrease quantity"
                      >
                        <Minus aria-hidden="true" className="h-4 w-4" />
                      </button>
                      <span className="min-w-[2.25rem] text-center font-mono text-base font-semibold">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(line.lineId, line.quantity + 1)}
                        className="flex h-10 w-10 items-center justify-center rounded-r-lg text-brand-ink active:bg-bg-elevated"
                        aria-label="Increase quantity"
                      >
                        <Plus aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                    <span className="font-mono text-base font-bold">
                      {formatMoney(line.unitPrice * line.quantity)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {counterMode ? (
          <div className="rounded-xl border border-line">
            <button
              type="button"
              aria-expanded={showDetails}
              onClick={() => setDetailsOpen((open) => !open)}
              className="flex h-11 w-full items-center justify-between gap-2 px-3 text-sm font-semibold"
            >
              <span className="flex min-w-0 items-center gap-2">
                <UserRound aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                <span className="truncate">
                  {linkedCustomer ? linkedCustomer.name : 'Customer & discounts'}
                </span>
              </span>
              <span className="text-xs font-normal text-text-muted">
                {showDetails ? 'Hide' : 'Add'}
              </span>
            </button>
            {showDetails ? (
              <div className="space-y-2 border-t border-line-subtle p-3">
                <PhoneField
                  label="Phone (loyalty)"
                  value={customerPhone}
                  onChange={(phone) => onCustomerPhoneChange?.(phone)}
                />
                <button
                  type="button"
                  disabled={customerLookupLoading || !customerPhone.trim()}
                  onClick={onLookupCustomer}
                  className="h-10 w-full rounded-xl border border-line bg-bg-elevated px-3 text-sm font-medium disabled:opacity-40"
                >
                  {customerLookupLoading ? '…' : 'Find customer'}
                </button>
                {linkedCustomer ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-xl border border-brand-primary/30 bg-brand-primary/10 px-3 py-2 text-sm">
                      <div>
                        <p className="font-medium">{linkedCustomer.name}</p>
                        <p className="text-xs text-brand-ink">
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

                    <div className="space-y-1.5 rounded-xl border border-line bg-bg-elevated/50 px-3 py-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-text-secondary">
                          Redeem loyalty points
                        </p>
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
                              onRedeemPointsChange?.(
                                Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              )
                            }
                            placeholder={`0 – ${linkedCustomer.loyaltyPoints} pts available`}
                            className={field}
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
                            className="flex min-h-10 w-full items-center justify-between rounded-lg border border-line bg-bg-elevated px-3 py-2 text-left text-xs disabled:opacity-40"
                          >
                            <span>{reward.name}</span>
                            <span className="font-mono text-brand-ink">{reward.pointsCost} pts</span>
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
                  className={field}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-text-muted">
                    Tip (₹)
                    <input
                      type="number"
                      min={0}
                      value={tipAmount || ''}
                      onChange={(e) => onTipChange?.(Number(e.target.value) || 0)}
                      className={`${field} mt-1`}
                    />
                  </label>
                  <label className="text-xs text-text-muted">
                    Coupon
                    <input
                      value={couponCode}
                      onChange={(e) => onCouponCodeChange?.(e.target.value)}
                      placeholder="CODE"
                      className={`${field} mt-1`}
                    />
                  </label>
                  <label className="text-xs text-text-muted">
                    Discount (₹)
                    <input
                      type="number"
                      min={0}
                      value={manualDiscount || ''}
                      onChange={(e) => onManualDiscountChange?.(Number(e.target.value) || 0)}
                      className={`${field} mt-1`}
                    />
                  </label>
                  <label className="text-xs text-text-muted">
                    Pay amount (₹)
                    <input
                      type="number"
                      min={0}
                      value={partialCashAmount ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        onPartialCashAmountChange?.(v === '' ? undefined : Number(v) || 0);
                      }}
                      placeholder="Full"
                      className={`${field} mt-1`}
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-line bg-bg-card px-4 pb-4 pt-3">
        {!unpaidBalance && lines.length > 0 ? (
          <div className="space-y-1">
            <SummaryRow label={t('pos.subtotal')} value={formatMoneyExact(subtotal)} />
            {discountPaise > 0 ? (
              <SummaryRow
                label={t('pos.loyaltyDiscount')}
                value={`−${formatMoney(discountPaise)}`}
                discount
              />
            ) : null}
            {bill && bill.addedTaxPaise > 0 ? (
              <SummaryRow label={t('pos.gst')} value={formatMoneyExact(bill.addedTaxPaise)} />
            ) : null}
            {tipPaise > 0 ? <SummaryRow label="Tip" value={formatMoneyExact(tipPaise)} /> : null}
            {atPayment.length > 0 ? (
              <p className="text-xs italic text-status-success">
                {atPayment.join(' and ')} applied at payment
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center justify-between border-t border-dashed border-line pt-2">
          <span className="text-base font-bold">
            {unpaidBalance ? t('pos.remaining') : t('pos.total')}
          </span>
          <span className="font-mono text-2xl font-bold">
            {unpaidBalance ? `₹${unpaidBalance.remaining.toFixed(2)}` : formatMoneyExact(duePaise)}
          </span>
        </div>
        {!unpaidBalance && bill && bill.includedTaxPaise > 0 ? (
          <p className="-mt-1 text-right text-xs text-text-muted">
            {t('pos.gstIncluded', { amount: formatMoneyExact(bill.includedTaxPaise) })}
          </p>
        ) : null}

        {tenderOpen && (canCharge || unpaidOrder) ? (
          <div className="space-y-2 rounded-xl border border-brand-primary/40 bg-brand-primary/5 p-2.5">
            {!cashDisabled ? (
              <>
                <label className="flex items-center gap-2 text-sm">
                  <span className="shrink-0 text-text-muted">{t('pos.cashReceived')}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={cashGiven}
                    onChange={(e) => setCashGiven(e.target.value)}
                    className={`${field} text-right font-mono`}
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
                    <span className="font-mono">
                      {formatMoneyExact(Math.abs(givenPaise - owedPaise))}
                    </span>
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={checkoutLoading || cashDisabled}
                onClick={() => {
                  setTenderOpen(false);
                  setCashGiven('');
                  onCash();
                }}
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-brand-primary text-sm font-bold text-on-brand disabled:opacity-40"
              >
                <Banknote aria-hidden="true" className="h-4 w-4" />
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
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-text-primary text-sm font-bold text-bg-card disabled:opacity-40"
              >
                <CreditCard aria-hidden="true" className="h-4 w-4" />
                {t('pos.upiCard')}
              </button>
            </div>
            {onlineDisabledReason ? (
              <p className="text-xs text-text-muted">{onlineDisabledReason}</p>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            disabled={!canCharge && !unpaidOrder}
            onClick={() => setTenderOpen(true)}
            className="h-14 w-full rounded-xl bg-brand-primary text-lg font-bold text-on-brand shadow-md transition hover:bg-brand-primary-dark active:scale-[0.99] disabled:opacity-40 disabled:shadow-none"
          >
            {checkoutLoading
              ? t('pos.processing')
              : unpaidOrder
                ? t('pos.payRemainder')
                : partialCashAmount
                  ? t('pos.payAmount')
                  : t('pos.payFull')}
          </button>
        )}

        <div className={`grid gap-2 ${tenderOpen ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            disabled={lines.length === 0 || holdLoading}
            onClick={onHold}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-semibold transition active:scale-[0.98] disabled:opacity-40"
          >
            <PauseCircle aria-hidden="true" className="h-4 w-4" />
            {holdLoading ? t('pos.holding') : t('pos.hold')}
          </button>
          {tenderOpen ? (
            <button
              type="button"
              onClick={() => {
                setTenderOpen(false);
                setCashGiven('');
              }}
              className="h-11 rounded-xl border border-line text-sm font-semibold text-text-secondary"
            >
              Back
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
