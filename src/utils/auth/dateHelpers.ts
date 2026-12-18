/**
 * Các hàm parse và format ngày tháng đa định dạng cho dữ liệu hóa đơn / kho / chứng từ.
 */

export function parseFlexibleDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;

  // Thử match dd/MM/yyyy hoặc MM/dd/yyyy kèm giờ
  const slashMatch = str.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
  );
  if (slashMatch) {
    const p1 = parseInt(slashMatch[1], 10);
    const p2 = parseInt(slashMatch[2], 10);
    const year = parseInt(slashMatch[3], 10);
    const hours = parseInt(slashMatch[4] || '0', 10);
    const minutes = parseInt(slashMatch[5] || '0', 10);
    const seconds = parseInt(slashMatch[6] || '0', 10);

    // Nếu p1 > 12 -> chắc chắn là dd/MM/yyyy
    // Nếu p2 > 12 -> chắc chắn là MM/dd/yyyy
    let month = p1;
    let day = p2;
    if (p1 > 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12) {
      month = p1;
      day = p2;
    } else {
      // Cả 2 <= 12: mặc định MM/dd/yyyy theo dữ liệu HOADON chuẩn
      month = p1;
      day = p2;
    }
    const d = new Date(year, month - 1, day, hours, minutes, seconds);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const direct = new Date(str);
  return Number.isNaN(direct.getTime()) ? null : direct;
}

export function formatUSDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatVNDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatVNDateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}
