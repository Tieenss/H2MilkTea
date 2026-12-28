import React, { useMemo } from 'react';
import type { ForecastData } from '../types/forecast';

interface SeasonalAnalysisProps {
  data: ForecastData[];
}

export interface SeasonalBucket {
  season: string;
  demand: number;
  percentage: number;
}

export interface WeekdayBucket {
  day: string;
  demand: number;
  percentage: number;
}

export interface SeasonalAnalysisResult {
  seasonalData: SeasonalBucket[];
  weekdayData: WeekdayBucket[];
  totalDemand: number;
  peakSeason: SeasonalBucket | null;
  peakWeekday: WeekdayBucket | null;
  lowWeekday: WeekdayBucket | null;
  hasRealData: boolean;
}

function parseForecastDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Hỗ trợ dd/MM/yyyy hoặc dd-MM-yyyy
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const parsed = new Date(year, month - 1, day);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const iso = new Date(trimmed);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

/**
 * Tính phân bố nhu cầu thực tế theo mùa và theo ngày trong tuần từ danh sách ForecastData.
 * Không dùng số liệu giả (mock data).
 */
export function computeSeasonalAndWeekdayStats(data: ForecastData[]): SeasonalAnalysisResult {
  const seasonLabels = ['Mùa xuân', 'Mùa hè', 'Mùa thu', 'Mùa đông'] as const;
  const weekdayLabels = [
    'Thứ 2',
    'Thứ 3',
    'Thứ 4',
    'Thứ 5',
    'Thứ 6',
    'Thứ 7',
    'Chủ nhật',
  ] as const;

  const seasonTotals = [0, 0, 0, 0];
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  let totalDemand = 0;

  for (const row of Array.isArray(data) ? data : []) {
    const qty = Number(row?.SoLuongThucTe) > 0
      ? Number(row.SoLuongThucTe)
      : Math.max(0, Number(row?.SoLuongDuBao) || 0);
    if (qty <= 0) continue;

    const date = parseForecastDate(row?.NgayDuBao);
    if (!date) continue;

    const month = date.getMonth() + 1; // 1..12
    // Q1 (Th1-3): Xuân, Q2 (Th4-6): Hè, Q3 (Th7-9): Thu, Q4 (Th10-12): Đông
    const seasonIdx = month <= 3 ? 0 : month <= 6 ? 1 : month <= 9 ? 2 : 3;
    seasonTotals[seasonIdx] += qty;

    // JS getDay(): 0 = Chủ nhật, 1 = Thứ 2 ... 6 = Thứ 7 -> quy về 0..6 (Thứ 2..Chủ nhật)
    const jsDay = date.getDay();
    const weekdayIdx = jsDay === 0 ? 6 : jsDay - 1;
    weekdayTotals[weekdayIdx] += qty;

    totalDemand += qty;
  }

  const roundedTotal = Math.round(totalDemand * 100) / 100;
  const hasRealData = roundedTotal > 0;

  const seasonalData: SeasonalBucket[] = seasonLabels.map((season, idx) => {
    const demand = Math.round(seasonTotals[idx] * 100) / 100;
    const percentage = hasRealData ? Math.round((demand / roundedTotal) * 100) : 0;
    return { season, demand, percentage };
  });

  const weekdayData: WeekdayBucket[] = weekdayLabels.map((day, idx) => {
    const demand = Math.round(weekdayTotals[idx] * 100) / 100;
    const percentage = hasRealData ? Math.round((demand / roundedTotal) * 100) : 0;
    return { day, demand, percentage };
  });

  const nonZeroSeasons = seasonalData.filter((s) => s.demand > 0);
  const peakSeason =
    nonZeroSeasons.length > 0
      ? nonZeroSeasons.reduce((best, cur) => (cur.demand > best.demand ? cur : best))
      : null;

  const nonZeroWeekdays = weekdayData.filter((d) => d.demand > 0);
  const peakWeekday =
    nonZeroWeekdays.length > 0
      ? nonZeroWeekdays.reduce((best, cur) => (cur.demand > best.demand ? cur : best))
      : null;
  const lowWeekday =
    nonZeroWeekdays.length > 0
      ? nonZeroWeekdays.reduce((min, cur) => (cur.demand < min.demand ? cur : min))
      : null;

  return {
    seasonalData,
    weekdayData,
    totalDemand: roundedTotal,
    peakSeason,
    peakWeekday,
    lowWeekday,
    hasRealData,
  };
}

export function SeasonalAnalysis({ data }: SeasonalAnalysisProps) {
  const stats = useMemo(() => computeSeasonalAndWeekdayStats(data), [data]);

  if (!stats.hasRealData) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground space-y-1.5">
        <p className="font-medium text-slate-700 dark:text-slate-200">
          Chưa đủ dữ liệu lịch sử để phân tích theo mùa &amp; ngày trong tuần
        </p>
        <p className="text-xs">
          Hệ thống sẽ tự động tổng hợp khi có bản ghi dự báo hoặc số liệu tiêu thụ thực tế gắn ngày cụ thể.
        </p>
      </div>
    );
  }

  const maxWeekdayDemand = Math.max(1, ...stats.weekdayData.map((w) => w.demand));

  return (
    <div className="space-y-6">
      {/* Phân tích theo mùa từ dữ liệu thật */}
      <div>
        <h4 className="font-medium mb-3">Phân tích theo mùa</h4>
        <div className="space-y-3">
          {stats.seasonalData.map((item, index) => (
            <div key={item.season} className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-3.5 h-3.5 rounded-full"
                  style={{ backgroundColor: `hsl(${index * 90}, 65%, 52%)` }}
                />
                <span className="text-sm">{item.season}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-24 bg-gray-200 dark:bg-slate-800 rounded-full h-2">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${item.percentage}%`,
                      backgroundColor: `hsl(${index * 90}, 65%, 52%)`,
                    }}
                  />
                </div>
                <span className="text-sm font-medium w-12 text-right tabular-nums">
                  {item.percentage}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Phân tích theo ngày trong tuần từ dữ liệu thật */}
      <div>
        <h4 className="font-medium mb-3">Phân tích theo ngày trong tuần</h4>
        <div className="space-y-2">
          {stats.weekdayData.map((item) => (
            <div key={item.day} className="flex items-center justify-between">
              <span className="text-sm">{item.day}</span>
              <div className="flex items-center gap-2">
                <div className="w-20 bg-gray-200 dark:bg-slate-800 rounded-full h-2">
                  <div
                    className="bg-blue-500 h-2 rounded-full"
                    style={{ width: `${Math.round((item.demand / maxWeekdayDemand) * 100)}%` }}
                  />
                </div>
                <span className="text-sm font-medium w-12 text-right tabular-nums">
                  {item.demand}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tóm tắt */}
      <div className="border-t pt-4">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-muted-foreground">Tổng nhu cầu</div>
            <div className="font-medium tabular-nums">{stats.totalDemand}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Mùa cao điểm</div>
            <div className="font-medium">
              {stats.peakSeason
                ? `${stats.peakSeason.season} (${stats.peakSeason.percentage}%)`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Ngày cao điểm</div>
            <div className="font-medium">{stats.peakWeekday?.day || '—'}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Ngày thấp điểm</div>
            <div className="font-medium">{stats.lowWeekday?.day || '—'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
