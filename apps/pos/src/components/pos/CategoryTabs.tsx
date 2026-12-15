interface CategoryTabsProps {
  categories: Array<{ id: string; name: string }>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

const pill =
  'shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition active:scale-95 min-h-10';
const activePill = 'border-brand-primary bg-brand-primary text-on-brand shadow-sm';
const idlePill =
  'border-line bg-bg-card text-text-secondary hover:border-brand-primary/50 hover:text-text-primary';

export function CategoryTabs({ categories, selectedId, onSelect }: CategoryTabsProps) {
  const tabs = [{ id: null, name: 'All' }, ...categories];
  return (
    <div role="tablist" aria-label="Menu categories" className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
      {tabs.map((category) => (
        <button
          key={category.id ?? 'all'}
          type="button"
          role="tab"
          aria-selected={selectedId === category.id}
          onClick={() => onSelect(category.id)}
          className={`${pill} ${selectedId === category.id ? activePill : idlePill}`}
        >
          {category.name}
        </button>
      ))}
    </div>
  );
}
