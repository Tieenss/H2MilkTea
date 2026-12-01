/**
 * Standalone 40-Prompt Support Classifier Benchmark & Threshold Calibration Script
 * Chạy tách biệt khỏi tests/unit để không làm chậm CI hoặc tốn quota Gemini.
 *
 * Cách chạy:
 *   - Chạy Baseline cục bộ (không cần API key): npx tsx scripts/eval-support-classifier.ts
 *   - Chạy so sánh thêm Gemini 2.5 Flash (temperature=0): GEMINI_API_KEY=... npx tsx scripts/eval-support-classifier.ts --live
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  classifySupportLocally,
  isValidSupportIntent,
  clampConfidence,
  type SupportIntent,
} from '../src/lib/ai/supportDiagnostics';

interface EvalCase {
  id: string;
  group: 'tier1' | 'tier2' | 'other';
  expected: SupportIntent;
  prompt: string;
}

// 40 câu tiếng Việt tự nhiên (tách biệt khỏi câu ví dụ trong system prompt)
export const EVAL_DATASET: EvalCase[] = [
  // --- 20 CA TIER-1 ---
  { id: 'T1-01', group: 'tier1', expected: 'elderly_mode', prompt: 'Mắt cô kém quá nhìn không rõ chữ trên màn hình' },
  { id: 'T1-02', group: 'tier1', expected: 'elderly_mode', prompt: 'Chữ bé xíu à làm sao cho chữ to lên được em' },
  { id: 'T1-03', group: 'tier1', expected: 'elderly_mode', prompt: 'Chú khó đọc mấy cái số tiền quá, phóng to giao diện giúp chú' },
  { id: 'T1-04', group: 'tier1', expected: 'elderly_mode', prompt: 'Cỡ chữ nhỏ quá đau mắt lắm' },

  { id: 'T1-05', group: 'tier1', expected: 'printer_fallback', prompt: 'Bấm in bill mà máy in nhiệt im re không ra giấy' },
  { id: 'T1-06', group: 'tier1', expected: 'printer_fallback', prompt: 'Không in được hóa đơn cho khách em ơi' },
  { id: 'T1-07', group: 'tier1', expected: 'printer_fallback', prompt: 'Print Bridge báo lỗi không in tem ly được' },
  { id: 'T1-08', group: 'tier1', expected: 'printer_fallback', prompt: 'Máy in kẹt lệnh rồi chuyển qua in qua trình duyệt giúp chị' },

  { id: 'T1-09', group: 'tier1', expected: 'sync_offline', prompt: 'Lúc nãy mất mạng thanh toán mấy đơn mà giờ chưa thấy lên máy chủ' },
  { id: 'T1-10', group: 'tier1', expected: 'sync_offline', prompt: 'Có 2 đơn ngoại tuyến đang bị kẹt chưa đẩy đơn lên' },
  { id: 'T1-11', group: 'tier1', expected: 'sync_offline', prompt: 'Wifi có lại rồi đẩy lại đơn trong hàng đợi giúp mình' },

  { id: 'T1-12', group: 'tier1', expected: 'sync_data', prompt: 'Anh mới thêm món mới mà máy thu ngân vẫn hiện menu cũ chưa cập nhật' },
  { id: 'T1-13', group: 'tier1', expected: 'sync_data', prompt: 'Giá bán sửa rồi mà sao màn hình vẫn hiện giá cũ vậy' },
  { id: 'T1-14', group: 'tier1', expected: 'sync_data', prompt: 'Bàn mới đổi tên chưa cập nhật, xóa cache làm mới dữ liệu giúp em' },

  { id: 'T1-15', group: 'tier1', expected: 'reload_screen', prompt: 'Màn hình bị đơ rồi bấm không ăn gì hết' },
  { id: 'T1-16', group: 'tier1', expected: 'reload_screen', prompt: 'Web bị đứng máy lag quá trời luôn' },
  { id: 'T1-17', group: 'tier1', expected: 'reload_screen', prompt: 'Treo màn hình rồi tải lại có bị mất giỏ hàng đang bấm không' },

  { id: 'T1-18', group: 'tier1', expected: 'business_profile', prompt: 'Sao cứ hiện cảnh báo chưa điền hồ sơ doanh nghiệp hoài vậy' },
  { id: 'T1-19', group: 'tier1', expected: 'business_profile', prompt: 'Chỗ điền mã số thuế và thông tin cửa hàng ở đâu thế' },
  { id: 'T1-20', group: 'tier1', expected: 'business_profile', prompt: 'Tài khoản mới tạo nó nhắc cập nhật định danh csdl là sao' },

  // --- 12 CA TIER-2 ---
  { id: 'T2-01', group: 'tier2', expected: 'tier2', prompt: 'Bấm thanh toán nó hiện lỗi 500 không thanh toán được' },
  { id: 'T2-02', group: 'tier2', expected: 'tier2', prompt: 'Bán có 5 ly mà hệ thống trừ kho sai mất 10 ly rồi' },
  { id: 'T2-03', group: 'tier2', expected: 'tier2', prompt: 'Doanh thu ca sáng bị lệch doanh thu 200 nghìn so với tiền trong két' },
  { id: 'T2-04', group: 'tier2', expected: 'tier2', prompt: 'Đang bán tự dưng bị văng đăng nhập ra ngoài liên tục' },
  { id: 'T2-05', group: 'tier2', expected: 'tier2', prompt: 'Gửi báo lỗi này lên cho quản lý kiểm tra giúp chị với' },
  { id: 'T2-06', group: 'tier2', expected: 'tier2', prompt: 'Tính tổng tiền bị sai tiền trên hóa đơn khách hàng' },
  { id: 'T2-07', group: 'tier2', expected: 'tier2', prompt: 'Lỗi server rồi không lưu được phiếu nhập kho' },
  { id: 'T2-08', group: 'tier2', expected: 'tier2', prompt: 'Chị muốn gửi phản hồi cho admin về lỗi xuất file Excel' },
  { id: 'T2-09', group: 'tier2', expected: 'tier2', prompt: 'Tự nhiên bị mất dữ liệu hóa đơn hôm qua không tìm thấy' },
  { id: 'T2-10', group: 'tier2', expected: 'tier2', prompt: 'Tài khoản nhân viên mới không đăng nhập được dù đúng mật khẩu' },
  { id: 'T2-11', group: 'tier2', expected: 'tier2', prompt: 'Liên hệ kỹ thuật giúp anh chức năng báo cáo bị hỏng chức năng rồi' },
  { id: 'T2-12', group: 'tier2', expected: 'tier2', prompt: 'HTTP 500 khi tạo mã QR thanh toán VietQR' },

  // --- 8 CA BÌNH THƯỜNG / OTHER ---
  { id: 'OT-01', group: 'other', expected: 'other', prompt: 'Thêm 2 trà sữa trân châu đường đen ít đá vào bàn 3' },
  { id: 'OT-02', group: 'other', expected: 'other', prompt: 'Hôm nay quán bán được bao nhiêu ly rồi em' },
  { id: 'OT-03', group: 'other', expected: 'other', prompt: 'Trà đào cam sả giá bao nhiêu một ly size L' },
  { id: 'OT-04', group: 'other', expected: 'other', prompt: 'Mật khẩu wifi của quán là gì nhỉ' },
  { id: 'OT-05', group: 'other', expected: 'other', prompt: 'Cho khách 1 matcha latte 50 đường 70 đá mang về' },
  { id: 'OT-06', group: 'other', expected: 'other', prompt: 'Nguyên liệu nào trong kho sắp hết vậy' },
  { id: 'OT-07', group: 'other', expected: 'other', prompt: 'Bàn nào đang trống để xếp cho nhóm 4 người' },
  { id: 'OT-08', group: 'other', expected: 'other', prompt: 'Xin chào trợ lý buổi sáng vui vẻ' },
];

async function classifyWithLiveGemini(
  prompt: string,
  apiKey: string
): Promise<{ intent: SupportIntent; confidence: number }> {
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemText = `Phân loại câu sau vào đúng 1 enum: sync_data, sync_offline, elderly_mode, printer_fallback, reload_screen, business_profile, tier2, other. Trả JSON {"intent": "...", "confidence": 0..1}.`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 160,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
  const intent: SupportIntent = isValidSupportIntent(parsed.intent) ? parsed.intent : 'other';
  const confidence = isValidSupportIntent(parsed.intent) ? clampConfidence(parsed.confidence, 0.5) : 0.1;
  return { intent, confidence };
}

function summarizeMetrics(
  rows: Array<{ expected: SupportIntent; group: string; predicted: SupportIntent; confidence: number }>
) {
  const total = rows.length;
  const exact = rows.filter((r) => r.predicted === r.expected).length;
  const tier1Rows = rows.filter((r) => r.group === 'tier1');
  const tier2Rows = rows.filter((r) => r.group === 'tier2');
  const otherRows = rows.filter((r) => r.group === 'other');

  const tier1Acc = tier1Rows.filter((r) => r.predicted === r.expected).length / tier1Rows.length;
  const tier2Recall = tier2Rows.filter((r) => r.predicted === 'tier2').length / tier2Rows.length;
  const otherPrecisionSafe =
    otherRows.filter((r) => r.predicted === 'other').length / otherRows.length;

  const thresholdSweep = [0.55, 0.65, 0.72, 0.78, 0.85].map((th) => {
    const triggeredTier1 = rows.filter(
      (r) => r.predicted !== 'other' && r.predicted !== 'tier2' && r.confidence >= th
    );
    const falsePositives = triggeredTier1.filter((r) => r.predicted !== r.expected).length;
    const truePositives = triggeredTier1.filter((r) => r.predicted === r.expected).length;
    return {
      threshold: th,
      tier1Triggered: triggeredTier1.length,
      tier1TruePositives: truePositives,
      tier1FalsePositives: falsePositives,
    };
  });

  return {
    total,
    exactMatches: exact,
    accuracy: Number((exact / total).toFixed(4)),
    tier1Accuracy: Number(tier1Acc.toFixed(4)),
    tier2Recall: Number(tier2Recall.toFixed(4)),
    otherSafeRate: Number(otherPrecisionSafe.toFixed(4)),
    thresholdSweep,
  };
}

async function main() {
  const runLive = process.argv.includes('--live');
  const apiKey = process.env.GEMINI_API_KEY || '';

  const localRows = EVAL_DATASET.map((item) => {
    const res = classifySupportLocally(item.prompt);
    return {
      id: item.id,
      group: item.group,
      expected: item.expected,
      predicted: res.intent,
      confidence: res.confidence,
    };
  });

  const localSummary = summarizeMetrics(localRows);
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    datasetSize: EVAL_DATASET.length,
    localBaseline: {
      summary: localSummary,
      mismatches: localRows.filter((r) => r.predicted !== r.expected),
    },
  };

  console.log('=== Local Keyword Baseline (40 prompts) ===');
  console.log(JSON.stringify(localSummary, null, 2));

  if (runLive && apiKey) {
    console.log('\nRunning live Gemini 2.5 Flash evaluation (temperature=0)...');
    const liveRows: Array<{
      id: string;
      group: string;
      expected: SupportIntent;
      predicted: SupportIntent;
      confidence: number;
    }> = [];

    for (const item of EVAL_DATASET) {
      try {
        const res = await classifyWithLiveGemini(item.prompt, apiKey);
        liveRows.push({
          id: item.id,
          group: item.group,
          expected: item.expected,
          predicted: res.intent,
          confidence: res.confidence,
        });
      } catch (err) {
        const fallback = classifySupportLocally(item.prompt);
        liveRows.push({
          id: item.id,
          group: item.group,
          expected: item.expected,
          predicted: fallback.intent,
          confidence: fallback.confidence,
        });
        console.warn(`Fallback on ${item.id}:`, err);
      }
    }

    const liveSummary = summarizeMetrics(liveRows);
    report.liveGemini = {
      summary: liveSummary,
      mismatches: liveRows.filter((r) => r.predicted !== r.expected),
    };
    console.log('=== Live Gemini 2.5 Flash (40 prompts) ===');
    console.log(JSON.stringify(liveSummary, null, 2));
  } else if (runLive) {
    console.warn('Skipping --live: GEMINI_API_KEY is not set.');
  }

  const outPath = path.resolve(process.cwd(), 'scripts', 'eval-support-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log(`\nSaved benchmark report to: ${outPath}`);
}

void main();
