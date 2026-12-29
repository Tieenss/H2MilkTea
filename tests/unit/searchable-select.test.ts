import { describe, expect, it } from 'vitest';
import {
  normalizeSearchText,
  filterSearchableOptions,
  type SearchableSelectOption,
} from '@/components/ui/searchable-select';

describe('SearchableSelect Vietnamese search helper', () => {
  const sampleOptions: SearchableSelectOption[] = [
    { value: 'NL005', label: 'NL005 - Sữa tươi không đường', sublabel: 'Hộp 1L' },
    { value: 'NL014', label: 'NL014 - Xốt đường đen Hàn Quốc', sublabel: 'Chai 1L' },
    { value: 'NL028', label: 'NL028 - Sả tươi', sublabel: 'Kg' },
    { value: 'SP022', label: 'TRÀ SỮA MATCHA', sublabel: 'SP022 • Trà sữa' },
  ];

  it('normalizes Vietnamese diacritics and đ/Đ accurately', () => {
    expect(normalizeSearchText('Sữa tươi không đường')).toBe('sua tuoi khong duong');
    expect(normalizeSearchText('Đường Đen')).toBe('duong den');
  });

  it('matches accent-insensitive multi-word queries and codes', () => {
    expect(filterSearchableOptions(sampleOptions, 'sua tuoi').map((o) => o.value)).toEqual(['NL005']);
    expect(filterSearchableOptions(sampleOptions, 'duong den').map((o) => o.value)).toEqual(['NL014']);
    expect(filterSearchableOptions(sampleOptions, 'nl028').map((o) => o.value)).toEqual(['NL028']);
    expect(filterSearchableOptions(sampleOptions, 'tra sua matcha').map((o) => o.value)).toEqual(['SP022']);
  });

  it('returns all options when query is empty and empty array when nothing matches', () => {
    expect(filterSearchableOptions(sampleOptions, '   ')).toHaveLength(4);
    expect(filterSearchableOptions(sampleOptions, 'khong ton tai')).toEqual([]);
  });
});
