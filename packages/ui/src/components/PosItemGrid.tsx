import { useEffect, useRef, useState } from 'react';

const CATEGORY_COLORS = [
  '#9a3412',
  '#0f766e',
  '#6d28d9',
  '#1d4ed8',
  '#be123c',
  '#a16207',
  '#0e7490',
  '#4c1d95',
];

export interface PosGridItem {
  id: string;
  name: string;
  price: number;
  /** Set during happy hour when `price` is discounted */
  regularPrice?: number;
  isAvailable: boolean;
  imageUrl?: string | null;
  isVeg?: boolean | null;
  categoryId?: string;
  customizable?: boolean;
}

interface PosItemGridProps {
  items: PosGridItem[];
  quantities?: Record<string, number>;
  onAdd: (item: { id: string; name: string; price: number }) => void;
  onCustomize?: (item: PosGridItem) => void;
  showPhotos?: boolean;
  emptyHint?: string;
}

function categoryColor(id: string | undefined): string {
  if (!id) return CATEGORY_COLORS[0];
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const letters = parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
  return letters || '?';
}

function scrollParent(el: HTMLElement): Element | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(`${style.overflowY}${style.overflow}`)) return node;
    node = node.parentElement;
  }
  return null;
}

function isInView(el: HTMLElement, root: Element | null): boolean {
  const box = el.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return false;
  const bounds = root
    ? root.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
  // A zero-height scrollport has not been laid out yet; load rather than wait forever.
  if (bounds.bottom - bounds.top < 1) return true;
  return box.bottom > bounds.top && box.top < bounds.bottom && box.right > bounds.left && box.left < bounds.right;
}

function ItemPhoto({
  name,
  imageUrl,
  categoryId,
  unavailable,
}: {
  name: string;
  imageUrl?: string | null;
  categoryId?: string;
  unavailable?: boolean;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(imageUrl) && inView && !failed;

  useEffect(() => {
    setFailed(false);
    const el = frameRef.current;
    if (!imageUrl || !el) {
      setInView(false);
      return;
    }
    const root = scrollParent(el);
    // Native loading="lazy" uses the window, so tiles in this panel never request their photo.
    if (typeof IntersectionObserver === 'undefined' || isInView(el, root)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { root, rootMargin: '240px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [imageUrl]);

  return (
    <div
      ref={frameRef}
      className="relative aspect-[4/3] w-full shrink-0 overflow-hidden"
      style={{ backgroundColor: categoryColor(categoryId) }}
    >
      <span className="absolute inset-0 z-0 flex items-center justify-center font-mono text-2xl font-bold tracking-wide text-white/90">
        {initials(name)}
      </span>
      {showImage ? (
        <img
          src={imageUrl!}
          alt=""
          width={320}
          height={240}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 z-[1] h-full w-full object-cover ${unavailable ? 'grayscale' : ''}`}
          onError={() => setFailed(true)}
        />
      ) : null}
      {unavailable ? (
        <span className="absolute inset-0 z-[2] flex items-center justify-center bg-neutral-950/45">
          <span className="rounded-full bg-neutral-950/85 px-3 py-1 text-xs font-semibold text-white">
            Out of stock
          </span>
        </span>
      ) : null}
    </div>
  );
}

function Price({ item }: { item: PosGridItem }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="font-mono text-base font-bold text-text-primary">
        ₹{(item.price / 100).toFixed(0)}
      </span>
      {item.regularPrice != null && item.regularPrice > item.price ? (
        <span className="font-mono text-xs text-text-muted line-through">
          ₹{(item.regularPrice / 100).toFixed(0)}
        </span>
      ) : null}
    </span>
  );
}

function VegMark({ isVeg }: { isVeg?: boolean | null }) {
  if (isVeg == null) return null;
  return (
    <span
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] bg-white ${
        isVeg ? 'border-green-600' : 'border-red-600'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-green-600' : 'bg-red-600'}`} />
    </span>
  );
}

function QtyBadge({ qty, className = '' }: { qty: number; className?: string }) {
  if (qty <= 0) return null;
  return (
    <span
      aria-label={`${qty} in order`}
      className={`flex h-7 min-w-7 items-center justify-center rounded-full bg-brand-primary px-2 font-mono text-sm font-bold text-on-brand shadow-md ring-2 ring-bg-card ${className}`}
    >
      {qty}
    </span>
  );
}

function ItemTile({
  item,
  qty,
  showPhotos,
  onAdd,
  onCustomize,
}: {
  item: PosGridItem;
  qty: number;
  showPhotos: boolean;
  onAdd: () => void;
  onCustomize?: () => void;
}) {
  const holdRef = useRef<number | null>(null);
  const suppressRef = useRef(false);

  function clearHold() {
    if (holdRef.current != null) {
      window.clearTimeout(holdRef.current);
      holdRef.current = null;
    }
  }

  // The whole tile is the button (tap adds, long-press opens options); the "Add" pill is visual only.
  const handlers = {
    disabled: !item.isAvailable,
    onPointerDown: () => {
      if (!item.isAvailable || !onCustomize) return;
      suppressRef.current = false;
      clearHold();
      holdRef.current = window.setTimeout(() => {
        suppressRef.current = true;
        onCustomize();
      }, 450);
    },
    onPointerUp: clearHold,
    onPointerLeave: clearHold,
    onPointerCancel: clearHold,
    onClick: () => {
      if (suppressRef.current) {
        suppressRef.current = false;
        return;
      }
      onAdd();
    },
  };

  if (!showPhotos) {
    return (
      <button
        type="button"
        {...handlers}
        className={`group flex min-h-14 w-full items-center gap-3 rounded-xl border bg-bg-card px-3 py-2 text-left shadow-sm transition hover:border-brand-primary/60 active:bg-bg-elevated disabled:cursor-not-allowed disabled:opacity-60 ${
          qty > 0 ? 'border-brand-primary/60' : 'border-line'
        }`}
      >
        <VegMark isVeg={item.isVeg} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-sm font-semibold text-text-primary">{item.name}</span>
          {!item.isAvailable ? (
            <span className="text-xs font-medium text-status-error">Out of stock</span>
          ) : onCustomize ? (
            <span className="text-xs text-text-muted">Options available</span>
          ) : null}
        </span>
        <Price item={item} />
        {qty > 0 ? (
          <QtyBadge qty={qty} />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-lg font-bold text-on-brand group-disabled:bg-bg-elevated group-disabled:text-text-muted"
          >
            +
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      {...handlers}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-bg-card text-left shadow-sm transition hover:-translate-y-px hover:border-brand-primary/60 hover:shadow-md active:translate-y-0 active:scale-[0.99] disabled:cursor-not-allowed disabled:hover:translate-y-0 ${
        qty > 0 ? 'border-brand-primary ring-1 ring-brand-primary/40' : 'border-line'
      }`}
    >
      <ItemPhoto
        name={item.name}
        imageUrl={item.imageUrl}
        categoryId={item.categoryId}
        unavailable={!item.isAvailable}
      />
      <QtyBadge qty={qty} className="absolute right-2 top-2 z-10" />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
        <span className="flex items-start gap-1.5">
          <span className="mt-0.5">
            <VegMark isVeg={item.isVeg} />
          </span>
          <span className="line-clamp-2 min-h-[2.5em] text-sm font-semibold leading-tight text-text-primary">
            {item.name}
          </span>
        </span>
        <span className="flex items-center justify-between gap-2">
          <Price item={item} />
          {item.isAvailable ? (
            <span className="flex items-center gap-1 text-[11px] font-medium text-status-success">
              <span className="h-1.5 w-1.5 rounded-full bg-status-success" />
              {onCustomize ? 'Options' : 'Available'}
            </span>
          ) : null}
        </span>
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-9 items-center justify-center rounded-lg bg-brand-primary text-sm font-semibold text-on-brand transition group-hover:bg-brand-primary-dark group-disabled:bg-bg-elevated group-disabled:text-text-muted"
        >
          {item.isAvailable ? '+ Add' : 'Unavailable'}
        </span>
      </span>
    </button>
  );
}

export function PosItemGrid({
  items,
  quantities = {},
  onAdd,
  onCustomize,
  showPhotos = true,
  emptyHint,
}: PosItemGridProps) {
  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line bg-bg-card/40 p-12 text-center">
        <p className="text-base text-text-secondary">
          {emptyHint ?? 'No items in this category.'}
        </p>
        <p className="max-w-sm text-sm text-text-muted">
          Add menu items in ERP → Menu, then refresh this screen.
        </p>
      </div>
    );
  }

  return (
    <div
      className={
        showPhotos
          ? 'grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3 xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]'
          : 'grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-2'
      }
    >
      {items.map((item) => (
        <ItemTile
          key={item.id}
          item={item}
          qty={quantities[item.id] ?? 0}
          showPhotos={showPhotos}
          onAdd={() => onAdd({ id: item.id, name: item.name, price: item.price })}
          onCustomize={item.customizable && item.isAvailable && onCustomize ? () => onCustomize(item) : undefined}
        />
      ))}
    </div>
  );
}
