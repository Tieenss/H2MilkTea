'use client';

import * as React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

export function normalizeSearchText(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function filterSearchableOptions(
  options: readonly SearchableSelectOption[],
  query: string
): SearchableSelectOption[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [...options];

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  return options.filter((opt) => {
    const haystack = normalizeSearchText(
      `${opt.label} ${opt.value} ${opt.sublabel || ''} ${opt.keywords || ''}`
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

export interface SearchableSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  triggerClassName?: string;
  contentClassName?: string;
  icon?: React.ReactNode;
  align?: 'start' | 'center' | 'end';
}

export function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Chọn...',
  searchPlaceholder = 'Tìm theo tên hoặc mã...',
  emptyText = 'Không tìm thấy kết quả phù hợp',
  disabled = false,
  triggerClassName,
  contentClassName,
  icon,
  align = 'start',
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = React.useMemo(
    () => filterSearchableOptions(options, query),
    [options, query]
  );

  React.useEffect(() => {
    if (open) {
      setQuery('');
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const handleSelect = (nextValue: string) => {
    onValueChange(nextValue);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen} modal={true}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs transition-colors',
            'hover:bg-accent/40 focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            triggerClassName
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate text-left">
            {icon && <span className="shrink-0">{icon}</span>}
            <span className={cn('truncate', !selectedOption && 'text-muted-foreground')}>
              {selectedOption ? selectedOption.label : placeholder}
            </span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align={align}
        sideOffset={4}
        className={cn(
          'z-[70] w-[var(--radix-popover-trigger-width)] min-w-[260px] max-w-[92vw] p-0 overflow-hidden bg-popover text-popover-foreground border border-border shadow-lg rounded-lg',
          contentClassName
        )}
      >
        {/* Thanh tìm kiếm */}
        <div className="flex items-center gap-2 border-b border-border px-2.5 py-2 bg-muted/30">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredOptions.length > 0) {
                e.preventDefault();
                handleSelect(filteredOptions[0].value);
              }
            }}
            placeholder={searchPlaceholder}
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            aria-label={searchPlaceholder}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Danh sách kết quả */}
        <div
          className="max-h-64 overflow-y-auto p-1"
          onWheel={(e) => e.stopPropagation()}
        >
          {filteredOptions.length === 0 ? (
            <div className="py-6 px-3 text-center text-xs text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                    isSelected
                      ? 'bg-accent text-accent-foreground font-medium'
                      : 'hover:bg-accent/70 hover:text-accent-foreground'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{opt.label}</div>
                    {opt.sublabel && (
                      <div className="truncate text-xs text-muted-foreground">
                        {opt.sublabel}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })
          )}
        </div>

        {/* Footer đếm nhanh */}
        <div className="border-t border-border px-2.5 py-1.5 text-[11px] text-muted-foreground bg-muted/20 flex items-center justify-between">
          <span>
            {query
              ? `Tìm thấy ${filteredOptions.length}/${options.length} mục`
              : `Tổng ${options.length} mục`}
          </span>
          {filteredOptions.length > 0 && query && (
            <span className="hidden sm:inline">Enter để chọn nhanh</span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
