import { VI_WORD_NUM_MAP } from './types';

export function buildDisambiguationReply(
  candidateName: string,
  originalText: string,
  targetTable?: { id: string; name: string } | null
): string {
  const raw = (originalText || '').trim();
  const verb = /\b(bớt|xóa|hủy|bỏ|giảm|trừ)\b/i.test(raw) ? 'Bớt' : 'Thêm';

  // Tách phần bàn và % đường/đá để tránh nhầm số bàn hoặc % thành số lượng ly
  const withoutTableAndPct = raw
    .replace(/\b(?:bàn|ban|phòng|phong)\s*(?:số\s*)?(?:vip\s*)?\(?[a-z0-9]+\)?/gi, ' ')
    .replace(/\d+\s*%/g, ' ');

  let quantity = 1;
  const digitMatch = withoutTableAndPct.match(
    /\b(\d{1,3})\s*(?:ly|cốc|phần|cái|tách|món|chai|lon)?\b/i
  );
  if (digitMatch) {
    const parsed = parseInt(digitMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) quantity = parsed;
  } else {
    const wordMatch = withoutTableAndPct.match(
      /\b(một|mot|hai|ba|bốn|bon|tư|tu|năm|nam|sáu|sau|bảy|bay|tám|tam|chín|chin|mười|muoi)\b/i
    );
    if (wordMatch) {
      const mapped = VI_WORD_NUM_MAP[wordMatch[1].toLowerCase()];
      if (mapped) quantity = mapped;
    }
  }

  // Bảo toàn bàn mục tiêu từ targetTable hoặc trích xuất từ câu gốc
  let tableSuffix = '';
  if (targetTable?.name) {
    tableSuffix = ` cho ${targetTable.name}`;
  } else {
    const tableMatch = raw.match(/\b((?:bàn|phòng)\s*(?:số\s*)?(?:vip\s*)?\(?[a-z0-9]+\)?)/i);
    if (tableMatch) {
      tableSuffix = ` cho ${tableMatch[1].trim()}`;
    }
  }

  return `${verb} ${quantity} ${candidateName}${tableSuffix}`;
}
