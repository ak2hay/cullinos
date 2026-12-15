/** Shortcut bar. Mirrors the handlers in PosPage; F1–F12 are the outlet's quick-key items. */
export function KeyboardHints() {
  const hints = [
    { key: '/', label: 'Search' },
    { key: 'Code ↵', label: 'Add by code' },
    { key: 'F1–F12', label: 'Quick keys' },
    { key: 'Enter', label: 'Cash' },
    { key: 'H', label: 'Hold' },
    { key: 'Esc', label: 'Clear cart' },
  ];

  return (
    <div className="hidden shrink-0 items-center justify-end gap-x-4 gap-y-1 overflow-x-auto pl-32 text-xs text-text-muted md:flex">
      {hints.map((hint) => (
        <span key={hint.key} className="flex shrink-0 items-center gap-1.5">
          <kbd className="rounded-md border border-line bg-bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-secondary shadow-sm">
            {hint.key}
          </kbd>
          {hint.label}
        </span>
      ))}
    </div>
  );
}
