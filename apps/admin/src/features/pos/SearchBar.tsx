import { forwardRef } from 'react';
import { Search } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  /** Enter in the search box (e.g. add the item whose short code was typed). */
  onSubmit?: (value: string) => void;
}

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(
  function SearchBar({ value, onChange, onSubmit }, ref) {
    return (
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
        />
        <input
          ref={ref}
          type="search"
          aria-label="Search menu"
          placeholder="Start typing to search items or short code…"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onSubmit) {
              e.preventDefault();
              onSubmit(value);
            }
          }}
          className="h-11 w-full rounded-xl border border-line bg-bg-card pl-10 pr-3 text-sm shadow-sm outline-none transition placeholder:text-text-muted focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/25"
        />
      </div>
    );
  },
);
