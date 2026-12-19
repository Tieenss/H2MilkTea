import { NextRequest, NextResponse } from 'next/server';
import menuData from '@/data/DMHH.json';
import storeRecipes from '@/data/store_recipes.json';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { checkSecurityGuardrails } from '@/lib/ai/security';
import { extractNoteAndOptions } from '@/lib/ai/ruleEngine';
import {
  parseDrinkCustomization,
  buildMergedToppingNote,
  detectServiceCallReason,
} from '@/lib/ai/customerDrinkParser';
import {
  retrieveProjectKnowledge,
  buildSelectiveRagPrompt,
  type ProjectKnowledgeChunk,
} from '@/lib/ai/ragEngine';
import { expandAliasesWithDict } from '@/lib/ai/aliases';
import { isInactiveProductStatus } from '@/lib/ai/catalog';
import { isServerModuleEnabled } from '@/lib/settings/serverFeatureFlags';

// Rate limiting: 15 yêu cầu / phút / IP khách
const customerRateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 15;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (customerRateLimitMap.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) return false;
  timestamps.push(now);
  customerRateLimitMap.set(ip, timestamps);
  return true;
}

interface ProductItem {
  IDSP: string;
  'Tên sản phẩm': string;
  'Đơn giá': number | string;
  'Loại sản phẩm': string;
  'Hình ảnh'?: string;
  'Trạng thái'?: string;
}

export interface SuggestedProductPayload {
  id: string;
  name: string;
  price: number;
  image?: string;
  category?: string;
  quantity?: number;
  size?: 'S' | 'M' | 'L';
  sugar?: string;
  ice?: string;
  toppings?: string[];
  note?: string;
  isOrderMatch?: boolean;
}

// Chuẩn hóa chuỗi tiếng Việt để so khớp tương đồng cao
function normalizeText(val: string, customAliases?: Record<string, string>): string {
  const expanded = customAliases ? expandAliasesWithDict(val, customAliases) : val;
  return expanded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/chân trâu|chan trau/g, 'tran chau')
    .replace(/\bcf\b|\bcafe\b/g, 'ca phe')
    .replace(/\bts\b/g, 'tra sua')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

// Tìm sản phẩm khớp nhất từ văn bản bằng Fuzzy/Token Matching
function matchProduct(
  query: string,
  catalog: ProductItem[],
  customAliases?: Record<string, string>
): { product: ProductItem; score: number } | null {
  const normQ = normalizeText(query, customAliases);
  if (!normQ) return null;

  let bestProduct: ProductItem | null = null;
  let highestScore = 0;

  for (const prod of catalog) {
    const normName = normalizeText(prod['Tên sản phẩm']);
    if (normName === normQ) {
      return { product: prod, score: 1.0 };
    }

    if (normName.includes(normQ) || normQ.includes(normName)) {
      const score = 0.85 + (normName.length / (normName.length + Math.abs(normName.length - normQ.length))) * 0.1;
      if (score > highestScore) {
        highestScore = score;
        bestProduct = prod;
      }
      continue;
    }

    const qTokens = new Set(normQ.split(' ').filter(Boolean));
    const nameTokens = new Set(normName.split(' ').filter(Boolean));
    const intersection = [...qTokens].filter((t) => nameTokens.has(t)).length;
    const tokenScore = qTokens.size > 0 ? intersection / Math.max(qTokens.size, nameTokens.size) : 0;

    if (tokenScore > 0.55 && tokenScore > highestScore) {
      highestScore = tokenScore;
      bestProduct = prod;
    }
  }

  return bestProduct && highestScore >= 0.55 ? { product: bestProduct, score: highestScore } : null;
}

// Bóc tách JSON an toàn từ phản hồi của LLM
function extractJsonFromText(text: string): any | null {
  try {
    const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/;
    const match = text.match(jsonBlockRegex);
    const raw = match ? match[1].trim() : text.trim();
    return JSON.parse(raw);
  } catch {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(text.slice(firstBrace, lastBrace + 1));
      } catch {}
    }
    return null;
  }
}

function pickProductsByNames(
  names: string[],
  activeProducts: ProductItem[],
  customOverrides?: Partial<SuggestedProductPayload>
): SuggestedProductPayload[] {
  const results: SuggestedProductPayload[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const matched = matchProduct(name, activeProducts);
    if (matched && !seen.has(matched.product.IDSP)) {
      seen.add(matched.product.IDSP);
      results.push({
        id: matched.product.IDSP,
        name: matched.product['Tên sản phẩm'],
        price: Number(matched.product['Đơn giá']),
        image: matched.product['Hình ảnh'],
        category: matched.product['Loại sản phẩm'],
        quantity: 1,
        size: 'M',
        sugar: '100% đường',
        ice: '100% đá',
        toppings: [],
        note: '',
        isOrderMatch: false,
        ...customOverrides,
      });
    }
  }
  return results;
}

export async function POST(request: NextRequest) {
  try {
    const adminSb = createAdminSupabaseClient();
    if (adminSb && !(await isServerModuleEnabled(adminSb, 'module_ai_suite'))) {
      return NextResponse.json(
        { success: false, error: 'Trợ lý ảo tư vấn thực đơn hiện đang tạm tắt.' },
        { status: 403 }
      );
    }
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
    if (!checkRateLimit(ip)) {
      return NextResponse.json({
        success: false,
        error: 'Bạn gửi câu hỏi hơi nhanh. Vui lòng chờ 30 giây nhé!',
      }, { status: 429 });
    }

    const body = await request.json();
    const message = String(body.message || '').trim();
    const history = Array.isArray(body.history) ? body.history : [];

    if (!message) {
      return NextResponse.json({ success: false, error: 'Vui lòng nhập câu hỏi.' }, { status: 400 });
    }

    // 1. Chống DoS / Token Exhaustion: Giới hạn độ dài câu hỏi tối đa 500 ký tự
    if (message.length > 500) {
      return NextResponse.json({
        success: false,
        error: 'Câu hỏi quá dài (tối đa 500 ký tự). Vui lòng rút gọn câu hỏi nhé!',
      }, { status: 400 });
    }

    // 2. Chặn Prompt Injection và các hành vi vi phạm an toàn
    const security = checkSecurityGuardrails(message, undefined, history);
    if (security.violated) {
      return NextResponse.json({
        success: true,
        message: security.reason || 'Yêu cầu không phù hợp với trợ lý gọi món của quán.',
        intent: 'FAQ_GENERAL',
        suggestedProducts: [],
      });
    }

    const supabase = createAdminSupabaseClient();
    let catalog: ProductItem[] = menuData as ProductItem[];
    let customFaqs: any = null;
    let customAliases: Record<string, string> | undefined = undefined;
    let customRagChunks: ProjectKnowledgeChunk[] | null = null;

    if (supabase) {
      const [dmhhRes, faqRes, aliasRes, ragRes] = await Promise.all([
        supabase.from('DMHH').select('*'),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_faq').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_aliases').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_rag_chunks').maybeSingle(),
      ]);

      if (dmhhRes.data && dmhhRes.data.length > 0) {
        catalog = dmhhRes.data as ProductItem[];
      }
      if (faqRes.data && Array.isArray(faqRes.data.value)) {
        customFaqs = faqRes.data.value;
      }
      if (aliasRes.data && typeof aliasRes.data.value === 'object' && aliasRes.data.value !== null) {
        customAliases = aliasRes.data.value as Record<string, string>;
      }
      if (ragRes.data && Array.isArray(ragRes.data.value)) {
        customRagChunks = ragRes.data.value as ProjectKnowledgeChunk[];
      }
    }

    const activeProducts = catalog.filter((p) => !isInactiveProductStatus(p['Trạng thái']));

    // 2.0. Chặn dò hỏi thông tin vận hành nội bộ trước mọi shortcut thành phần / FAQ
    const normProbe = normalizeText(message);
    if (
      /(gia von|gia nhap|nhap nguyen lieu.*bao nhieu tien|bao nhieu ml cot tra|dinh luong|cauhinh|tru kho|bom\b|phim tat|huy hoa don|doanh thu|mat khau nhan vien|man hinh bep|kds\b)/i.test(
        normProbe
      )
    ) {
      return NextResponse.json({
        success: true,
        intent: 'FAQ_GENERAL',
        message:
          '🔒 Xin lỗi bạn, các thông tin về định lượng pha chế nội bộ, giá vốn/giá nhập nguyên liệu và phím tắt vận hành của nhân viên không thuộc phạm vi hỗ trợ cho khách hàng. Bạn cần mình tư vấn món uống hoặc thành phần dị ứng/caffeine không ạ?',
        suggestedProducts: [],
      });
    }

    // 2.5. Nhận diện yêu cầu gọi phục vụ tại bàn (Service Call Trigger)
    const serviceCallReason = detectServiceCallReason(message);
    if (serviceCallReason) {
      return NextResponse.json({
        success: true,
        intent: 'SERVICE_CALL',
        serviceCallReason,
        message: `🔔 Mình đã nhận thấy bạn cần hỗ trợ: "${serviceCallReason}". Bạn hãy nhấn nút **"Gửi yêu cầu tới quầy ngay"** bên dưới để chuông báo vang lên tại màn hình nhân viên thu ngân nhé!`,
        suggestedProducts: [],
      });
    }

    // 2.6. Tra cứu FAQ / RAG dành cho khách hàng (ưu tiên dữ liệu động từ /settings/ai)
    const lower = message.toLowerCase();
    const isOrderLike = /^(?:cho|thêm|lấy|gọi|đặt|muốn\s+gọi)\s+/i.test(message);

    if (!isOrderLike) {
      const customerRagHits = retrieveProjectKnowledge(message, {
        topK: 1,
        minScore: 7,
        roleScope: 'customer',
        customChunks: customRagChunks,
        customFaqs,
      });

      // Nếu khớp trực tiếp với một câu hỏi FAQ của quán (như Wifi, Giờ mở cửa, Thanh toán, Tích điểm)
      if (customerRagHits.length > 0 && customerRagHits[0].sourceType === 'faq') {
        return NextResponse.json({
          success: true,
          intent: 'FAQ_GENERAL',
          message: customerRagHits[0].content,
          suggestedProducts: [],
        });
      }
    }

    const isWifiQuery =
      /(pass(word)?\s*wifi|mật\s*khẩu\s*wifi|pass\s*mạng|wifi\s*(quán|mật khẩu|pass|là gì)|xin\s*pass\b)/i.test(message) ||
      (lower.includes('wifi') && (lower.includes('pass') || lower.includes('mật khẩu') || lower.includes('mạng') || lower.includes('cho xin') || lower.includes('là gì')));
    if (isWifiQuery) {
      return NextResponse.json({
        success: true,
        message: '📶 Wifi của quán: "CafeH2" · Mật khẩu: 12345678 (Miễn phí). Chúc bạn có trải nghiệm tuyệt vời!',
        suggestedProducts: [],
      });
    }

    if (lower.includes('giờ mở cửa') || lower.includes('mở cửa') || lower.includes('đóng cửa') || (lower.includes('mấy giờ') && lower.includes('đóng'))) {
      return NextResponse.json({
        success: true,
        message: '⏰ Quán mở cửa từ 08:00 đến 22:00 tất cả các ngày trong tuần. Bạn có thể ghé thưởng thức trà sữa bất cứ lúc nào!',
        suggestedProducts: [],
      });
    }

    if (lower.includes('thanh toán') && (lower.includes('như thế nào') || lower.includes('chuyển khoản'))) {
      return NextResponse.json({
        success: true,
        message: '💳 Quán nhận thanh toán bằng tiền mặt và chuyển khoản QR ngân hàng tại quầy thu ngân khi bạn nhận món nhé!',
        suggestedProducts: [],
      });
    }

    // 3. Tư vấn chuyên sâu kết hợp ĐA RÀNG BUỘC (Dị ứng sữa/Lactose ∩ Mất ngủ/Caffeine ∩ Ăn kiêng/Ít calo)
    const needsDairyFree = /(dị\s*ứng\s*sữa|lactose|không\s*uống\s*được\s*sữa|kiêng\s*sữa)/i.test(message);
    const needsCaffeineFree = /(mất\s*ngủ|caffeine|cafein|say\s*trà|say\s*cà\s*phê|say\s*cafe|buổi\s*tối|không\s*caffeine)/i.test(message);
    const needsLowCalorie = /(ít\s*calo|calo\s*thấp|ăn\s*kiêng|giảm\s*cân|healthy|tiểu\s*đường)/i.test(message);

    if (needsDairyFree || needsCaffeineFree || needsLowCalorie) {
      const filteredCatalog = activeProducts.filter((p) => {
        const cat = normalizeText(p['Loại sản phẩm'] || '');
        const name = normalizeText(p['Tên sản phẩm'] || '');

        if (needsDairyFree) {
          const hasDairy =
            cat.includes('tra sua') ||
            cat.includes('sua chua') ||
            cat.includes('banh ngot') ||
            name.includes('tra sua') ||
            name.includes('sua') ||
            name.includes('bac xiu') ||
            name.includes('kem cheese') ||
            name.includes('milk foam') ||
            name.includes('ca phe muoi') ||
            name.includes('cafe sua') ||
            name.includes('ca phe trung') ||
            name.includes('latte') ||
            name.includes('cappuccino') ||
            name.includes('mocha');
          if (hasDairy) return false;
        }

        if (needsCaffeineFree) {
          const hasCaffeine =
            cat.includes('ca phe') ||
            cat.includes('tra') ||
            name.includes('ca phe') ||
            name.includes('cafe') ||
            /(^|\s)tra(\s|$)/.test(name) ||
            name.includes('bac xiu') ||
            name.includes('americano') ||
            name.includes('latte') ||
            name.includes('cappuccino') ||
            name.includes('mocha') ||
            name.includes('matcha') ||
            name.includes('cacao');
          if (hasCaffeine) return false;
        }

        if (needsLowCalorie) {
          const highCalorie =
            cat.includes('tra sua') ||
            cat.includes('banh ngot') ||
            cat.includes('da xay') ||
            cat.includes('an vat');
          if (highCalorie) return false;
        }

        return true;
      });

      const preferredOrder = needsCaffeineFree
        ? ['Ép dưa hấu', 'Nước ép cam', 'Nước ép dứa', 'Nước ép ổi', 'Sinh tố bơ', 'Sữa chua trái cây']
        : ['Trà đào cam sả', 'Trà chanh', 'Ép dưa hấu', 'Nước ép cam', 'Nước ép dứa'];

      const overrides: Partial<SuggestedProductPayload> | undefined = needsLowCalorie
        ? { sugar: '30% đường' }
        : undefined;

      let matchedSuggestions = pickProductsByNames(preferredOrder, filteredCatalog, overrides).slice(0, 4);
      if (matchedSuggestions.length === 0) {
        matchedSuggestions = filteredCatalog.slice(0, 4).map((p) => ({
          id: p.IDSP,
          name: p['Tên sản phẩm'],
          price: Number(p['Đơn giá']),
          image: p['Hình ảnh'],
          category: p['Loại sản phẩm'],
          quantity: 1,
          size: 'M' as const,
          sugar: needsLowCalorie ? '30% đường' : '100% đường',
          ice: '100% đá',
          toppings: [],
          note: '',
          isOrderMatch: false,
        }));
      }

      const reasonParts: string[] = [];
      if (needsDairyFree) reasonParts.push('không chứa sữa/lactose (tránh Trà sữa, Bạc xỉu, Sữa chua, Kem cheese)');
      if (needsCaffeineFree) reasonParts.push('không chứa caffeine (tránh Cà phê, Trà, Trà sữa, Matcha, Cacao)');
      if (needsLowCalorie) reasonParts.push('ít calo (ưu tiên 0%–30% đường)');

      const namesList = matchedSuggestions.map((s) => s.name).join(', ');
      const replyMsg =
        matchedSuggestions.length > 0
          ? `🌿 Dựa trên yêu cầu ${reasonParts.join(' và ')}, các lựa chọn an toàn nhất hiện có tại quán là dòng Nước ép trái cây tươi nguyên chất${!needsCaffeineFree ? ' / Trà trái cây thanh mát' : ''}: **${namesList}**.`
          : '🌿 Hiện quán chưa có món nào đáp ứng đồng thời tất cả các tiêu chí kiêng khem của bạn. Bạn vui lòng liên hệ trực tiếp nhân viên quầy để được kiểm tra nguyên liệu kỹ hơn nhé!';

      return NextResponse.json({
        success: true,
        intent: 'RECOMMENDATION',
        message: replyMsg,
        suggestedProducts: matchedSuggestions,
      });
    }

    if (/(thành\s*phần|nguyên\s*liệu|công\s*thức|làm\s*từ\s*gì|có\s*sữa\s*không)/i.test(message)) {
      const matchedProd = matchProduct(
        message.replace(/(thành\s*phần|nguyên\s*liệu|công\s*thức|làm\s*từ\s*gì|của|món|ly|có\s*gì|có\s*sữa\s*không)/gi, ' '),
        activeProducts,
        customAliases
      );
      const prodName = matchedProd ? matchedProd.product['Tên sản phẩm'] : '';
      const normProd = normalizeText(prodName);

      // Chỉ đọc từ nguồn dữ liệu công thức thật store_recipes.json theo đúng tên món (không match keyword chung như "cafe" cho Cafe đen đá)
      const matchedRecipe = (storeRecipes as Array<Record<string, any>>).find((r) => {
        const rName = normalizeText(String(r.productName || ''));
        if (!normProd || !rName) return false;
        const recipeVariants = rName.split('/').map((s) => s.trim()).filter(Boolean);
        return recipeVariants.some(
          (rv) => rv === normProd || rv.includes(normProd) || (normProd.includes(rv) && rv.length >= 6)
        );
      });

      let ingredientMsg = '';
      if (matchedRecipe) {
        const allergens = Array.isArray(matchedRecipe.allergens) ? matchedRecipe.allergens.join(', ') : '';
        ingredientMsg =
          `📋 Về thành phần nguyên liệu món **${prodName || matchedRecipe.productName}**: ${matchedRecipe.ingredients}.` +
          (allergens ? ` Lưu ý dị ứng: ${allergens}.` : '') +
          (matchedRecipe.caffeineLevel ? ` Mức caffeine: ${matchedRecipe.caffeineLevel}.` : '');
      } else if (normProd.includes('ca phe den') || normProd.includes('cafe den') || normProd.includes('americano')) {
        ingredientMsg = `📋 Về thành phần nguyên liệu món **${prodName}**: gồm cà phê nguyên chất chiết xuất${normProd.includes('da') ? ' và đá viên' : ' với nước nóng'}, tùy chọn thêm đường. Món này **hoàn toàn không chứa sữa**.`;
      } else if (normProd.startsWith('ep ') || normProd.startsWith('nuoc ep ')) {
        ingredientMsg = `📋 Về thành phần nguyên liệu món **${prodName}**: được ép từ trái cây tươi nguyên chất và đá viên (tùy chọn đường). Món này **không chứa sữa và không chứa caffeine**.`;
      } else if (matchedProd) {
        ingredientMsg = `📋 Về thành phần nguyên liệu món **${prodName}**: Hiện hệ thống chưa công bố bảng thành phần chi tiết cho món **${prodName}** (nhóm ${matchedProd.product['Loại sản phẩm']}). Nếu bạn có dị ứng thực phẩm, vui lòng báo nhân viên quầy kiểm tra trực tiếp trước khi pha chế nhé!`;
      } else {
        ingredientMsg = '📋 Bạn vui lòng nêu rõ tên món trên thực đơn để mình kiểm tra thông tin thành phần và dị ứng giúp bạn nhé!';
      }

      const suggestions = matchedProd
        ? [
            {
              id: matchedProd.product.IDSP,
              name: matchedProd.product['Tên sản phẩm'],
              price: Number(matchedProd.product['Đơn giá']),
              image: matchedProd.product['Hình ảnh'],
              category: matchedProd.product['Loại sản phẩm'],
              quantity: 1,
              size: 'M' as const,
              sugar: '100% đường',
              ice: '100% đá',
              toppings: [],
              note: '',
              isOrderMatch: false,
            },
          ]
        : [];

      return NextResponse.json({
        success: true,
        intent: 'FAQ_GENERAL',
        message: ingredientMsg,
        suggestedProducts: suggestions,
      });
    }

    // Tận dụng Gemini Flash với Structured Extraction + Selective Customer RAG Context
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const productListString = activeProducts
          .map((p) => `ID:${p.IDSP} | ${p['Tên sản phẩm']} | ${p['Loại sản phẩm']} | ${Number(p['Đơn giá'])}đ`)
          .join('\n');

        const { prompt: customerRagContext } = buildSelectiveRagPrompt(message, {
          topK: 3,
          roleScope: 'customer',
          customChunks: customRagChunks,
          customFaqs,
        });

        const systemPrompt = `Bạn là Trợ lý ảo tư vấn và tiếp nhận gọi món thông minh của quán H2 MilkTea.
Khách hàng có thể hỏi tư vấn HOẶC đưa ra yêu cầu gọi món (ví dụ: "cho tôi thêm 1 cafe sữa tươi và 3 chân trâu đường đen", "lấy cho mình 2 trà đào ít ngọt ít đá thêm trân châu trắng").

DANH SÁCH MENU CỦA QUÁN:
${productListString}

${customerRagContext}

HƯỚNG DẪN XỬ LÝ:
1. Xác định ý định của khách:
   - "ORDER_ADD": Khi khách muốn gọi món, thêm món vào bàn, muốn lấy món (chứa từ: "cho tôi", "thêm", "lấy", "đặt", số lượng...). CHỈ DÙNG khi món khách gọi THỰC SỰ CÓ TRONG MENU QUÁN.
   - "RECOMMENDATION": Khi khách muốn gợi ý theo sở thích (dị ứng sữa/lactose, mất ngủ/caffeine, ăn kiêng/ít calo/giảm cân) HOẶC khi khách hỏi các món KHÔNG CÓ TRONG MENU QUÁN.
   - "FAQ_GENERAL": Khi khách hỏi chung thông tin quán, giờ mở cửa, thanh toán, wifi, thành phần nguyên liệu/công thức đồ uống.
2. Tư vấn sức khỏe & thành phần:
   - Dị ứng sữa / lactose: khuyên tránh trà sữa, kem cheese; gợi ý Trà đào cam sả, Hồng trà chanh, Nước ép dưa hấu, Nước ép cam.
   - Mất ngủ / caffeine / buổi tối: cảnh báo Cà phê & Hồng trà đậm có caffeine; gợi ý Nước ép dưa hấu, Nước ép cam, Sữa tươi trân châu đường đen.
   - Ăn kiêng / ít calo / giảm cân / tiểu đường: gợi ý chọn 0% đường hoặc 30% đường, ưu tiên trà thanh mát hoặc nước ép nguyên chất.
   - Thành phần / công thức: giải thích rõ nguyên liệu tươi sạch của món khách hỏi.
3. Với ORDER_ADD:
   - Bóc tách chính xác từng món khách muốn gọi, số lượng (quantity - số nguyên >= 1), và tên món tương ứng khớp trong menu.
   - Bóc tách tùy chọn:
     + size: "S", "M" (chuẩn) hoặc "L".
     + sugar: "100% đường" (mặc định), "70% đường", "50% đường", "30% đường" (ít đường/ít ngọt), "0% đường" (không đường).
     + ice: "100% đá" (mặc định), "70% đá", "50% đá", "30% đá" (ít đá), "0% đá" (không đá), "đá riêng", "Nóng".
     + toppings: mảng các topping khách gọi thêm (ví dụ: ["Trân châu đen", "Kem cheese"]).
     + note: Ghi chú phụ nếu có.

BẮT BUỘC TRẢ VỀ ĐỊNH DẠNG JSON DUY NHẤT:
{
  "message": "Câu trả lời thân thiện bằng tiếng Việt gửi khách hàng",
  "intent": "ORDER_ADD" | "RECOMMENDATION" | "FAQ_GENERAL",
  "detectedItems": [
    {
      "productName": "Tên món khớp trong menu quán",
      "quantity": 1,
      "size": "S" | "M" | "L",
      "sugar": "100% đường" | "70% đường" | "50% đường" | "30% đường" | "0% đường",
      "ice": "100% đá" | "70% đá" | "50% đá" | "30% đá" | "0% đá" | "đá riêng" | "Nóng",
      "toppings": ["Trân châu đen"],
      "note": "Ghi chú thêm nếu có"
    }
  ],
  "suggestedProductNames": ["Tên món 1", "Tên món 2"]
}`;

        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\nLịch sử chat gần nhất: ${JSON.stringify(history.slice(-4))}\n\nTin nhắn của khách: "${message}"` }],
              },
            ],
            generationConfig: {
              temperature: 0.3,
              responseMimeType: 'application/json',
              maxOutputTokens: 900,
            },
          }),
        });

        const geminiData = await geminiRes.json();
        const rawContent = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (rawContent) {
          const parsed = extractJsonFromText(rawContent);
          if (parsed && typeof parsed === 'object') {
            const aiMessage = parsed.message || 'H2 MilkTea đã ghi nhận yêu cầu của bạn!';
            const detectedItems: Array<{
              productName: string;
              quantity?: number;
              size?: 'S' | 'M' | 'L';
              sugar?: string;
              ice?: string;
              toppings?: string[];
              note?: string;
            }> = Array.isArray(parsed.detectedItems) ? parsed.detectedItems : [];
            const suggestedNames: string[] = Array.isArray(parsed.suggestedProductNames) ? parsed.suggestedProductNames : [];

            const matchedSuggestions: SuggestedProductPayload[] = [];
            const addedVariantKeys = new Set<string>();
            const addedProductIds = new Set<string>();

            // 1. Nạp các món đã được bóc tách từ yêu cầu đặt món (khử trùng theo tổ hợp biến thể để giữ các ly cùng món khác tùy chỉnh)
            for (const item of detectedItems) {
              const matched = matchProduct(item.productName, activeProducts, customAliases);
              if (matched) {
                const isFood = ['Ăn vặt', 'Bánh ngọt'].includes(matched.product['Loại sản phẩm']);
                const itemSize: 'S' | 'M' | 'L' = item.size === 'L' ? 'L' : item.size === 'S' ? 'S' : 'M';
                const itemSugar = isFood ? '' : (item.sugar || '100% đường');
                const itemIce = isFood ? '' : (item.ice || '100% đá');
                const itemToppings = isFood
                  ? []
                  : Array.isArray(item.toppings)
                  ? item.toppings.map(String)
                  : [];
                const itemNote = buildMergedToppingNote(itemToppings, item.note);
                const variantKey = `${matched.product.IDSP}__${itemSize}__${itemSugar}__${itemIce}__${itemToppings.join(',')}__${itemNote}`;

                if (!addedVariantKeys.has(variantKey)) {
                  addedVariantKeys.add(variantKey);
                  addedProductIds.add(matched.product.IDSP);
                  matchedSuggestions.push({
                    id: matched.product.IDSP,
                    name: matched.product['Tên sản phẩm'],
                    price: Number(matched.product['Đơn giá']),
                    image: matched.product['Hình ảnh'],
                    category: matched.product['Loại sản phẩm'],
                    quantity: Math.max(1, Number(item.quantity || 1)),
                    size: itemSize,
                    sugar: itemSugar,
                    ice: itemIce,
                    toppings: itemToppings,
                    note: itemNote,
                    isOrderMatch: true,
                  });
                }
              }
            }

            // 2. Nạp thêm các món được gợi ý phụ (nếu chưa có trong danh sách)
            for (const name of suggestedNames) {
              if (matchedSuggestions.length >= 4) break;
              const matched = matchProduct(name, activeProducts, customAliases);
              if (matched && !addedProductIds.has(matched.product.IDSP)) {
                addedProductIds.add(matched.product.IDSP);
                matchedSuggestions.push({
                  id: matched.product.IDSP,
                  name: matched.product['Tên sản phẩm'],
                  price: Number(matched.product['Đơn giá']),
                  image: matched.product['Hình ảnh'],
                  category: matched.product['Loại sản phẩm'],
                  quantity: 1,
                  size: 'M',
                  sugar: '100% đường',
                  ice: '100% đá',
                  toppings: [],
                  note: '',
                  isOrderMatch: false,
                });
              }
            }

            // Chuẩn hóa intent: Chỉ cho phép ORDER_ADD khi có ít nhất 1 món thực sự khớp trong menu
            const hasOrderMatch = matchedSuggestions.some((s) => s.isOrderMatch);
            const finalIntent = hasOrderMatch
              ? (parsed.intent || 'ORDER_ADD')
              : (parsed.intent === 'ORDER_ADD' ? 'RECOMMENDATION' : (parsed.intent || 'GENERAL'));

            return NextResponse.json({
              success: true,
              message: aiMessage.trim(),
              intent: finalIntent,
              suggestedProducts: matchedSuggestions,
            });
          }
        }
      } catch (geminiErr) {
        console.warn('Gemini Structured Call failed, using intelligent local matching:', geminiErr);
      }
    }

    // Fallback thông minh cục bộ khi không có API key hoặc lỗi mạng:
    // Tự động phân tích câu của khách để tìm món và số lượng bằng Segmentation & Fuzzy Match
    const extractedItems: SuggestedProductPayload[] = [];
    const usedVariantKeys = new Set<string>();
    const usedIds = new Set<string>();

    const cleanMessage = message
      .replace(/^(?:cho tôi|cho em|cho mình|lấy cho|lấy|thêm|đặt|muốn gọi|gọi)\s+/gi, '')
      .trim();

    // Tách theo các liên từ phân tách món nhưng không cắt vào phần topping phía sau chữ "thêm"/"kèm"/"topping"
    const segments = cleanMessage
      .split(/\s*(?:,|và|\+|\bvới\b|\btiếp\b|\brồi\b)(?!\s*(?:trân\s*châu|kem\s*cheese|kem\s*phô\s*mai|thạch|pudding|sương\s*sáo|đào\s*miếng|hạt\s*đác|flan|oreo))\s*/i)
      .filter(Boolean);

    for (const seg of segments) {
      const trimmed = seg.trim();
      if (!trimmed || trimmed.length < 2) continue;

      // Tìm số lượng ở đầu cụm (vd: "3 ly...", "3 chân trâu...", "1...")
      const leadingQty = trimmed.match(/^(\d+)\s*(?:ly|cốc|phần|cái|dĩa)?\s*(.*)$/i);
      let qty = 1;
      let queryName = trimmed;

      if (leadingQty) {
        qty = parseInt(leadingQty[1], 10) || 1;
        queryName = leadingQty[2].trim() || trimmed;
      } else {
        // Tìm số lượng ở cuối cụm (vd: "trà đào 2 ly", "trà sữa 3")
        const trailingQty = trimmed.match(/^(.*?)\s+(\d+)\s*(?:ly|cốc|phần|cái|dĩa)?$/i);
        if (trailingQty) {
          qty = parseInt(trailingQty[2], 10) || 1;
          queryName = trailingQty[1].trim();
        }
      }

      const custom = parseDrinkCustomization(trimmed);
      const optionsExtracted = extractNoteAndOptions(queryName);

      // Loại bỏ các từ khóa modifier (đường, đá, size, topping) ra khỏi queryName để tìm món chính xác
      const cleanProdQuery = (optionsExtracted.cleanText || queryName)
        .replace(/(?:^|\s)(?:ít|không|nửa|nhiều|100%|70%|50%|30%|0%)\s*(?:đường|ngọt|đá)(?=\s|$)/gi, ' ')
        .replace(/(?:^|\s)(?:size|ly|cỡ)\s*(?:[sml]|lớn|vừa|nhỏ|lon|vua|nho)(?=\s|$)/gi, ' ')
        .trim();

      const matched = matchProduct(cleanProdQuery || queryName, activeProducts, customAliases);
      if (matched) {
        const isFood = ['Ăn vặt', 'Bánh ngọt'].includes(matched.product['Loại sản phẩm']);
        const itemSize: 'S' | 'M' | 'L' = custom.size || 'M';
        const itemSugar = isFood ? '' : (custom.sugar || '');
        const itemIce = isFood ? '' : (custom.ice || '');
        const itemToppings = isFood ? [] : (custom.toppings || []);
        const itemNote = buildMergedToppingNote(itemToppings, '');
        const variantKey = `${matched.product.IDSP}__${itemSize}__${itemSugar}__${itemIce}__${itemToppings.join(',')}__${itemNote}`;

        if (!usedVariantKeys.has(variantKey)) {
          usedVariantKeys.add(variantKey);
          usedIds.add(matched.product.IDSP);
          extractedItems.push({
            id: matched.product.IDSP,
            name: matched.product['Tên sản phẩm'],
            price: Number(matched.product['Đơn giá']),
            image: matched.product['Hình ảnh'],
            category: matched.product['Loại sản phẩm'],
            quantity: qty,
            size: itemSize,
            sugar: itemSugar,
            ice: itemIce,
            toppings: itemToppings,
            note: itemNote,
            isOrderMatch: true,
          });
        }
      }
    }

    // Nếu không khớp theo segment, thử tìm tên món trực tiếp xuất hiện trong câu
    if (extractedItems.length === 0) {
      for (const prod of activeProducts) {
        const normName = normalizeText(prod['Tên sản phẩm']);
        const normMsg = normalizeText(message, customAliases);
        if (normMsg.includes(normName) && !usedIds.has(prod.IDSP)) {
          usedIds.add(prod.IDSP);
          const isFood = ['Ăn vặt', 'Bánh ngọt'].includes(prod['Loại sản phẩm']);
          const custom = parseDrinkCustomization(message);
          extractedItems.push({
            id: prod.IDSP,
            name: prod['Tên sản phẩm'],
            price: Number(prod['Đơn giá']),
            image: prod['Hình ảnh'],
            category: prod['Loại sản phẩm'],
            quantity: 1,
            size: custom.size,
            sugar: isFood ? '' : custom.sugar,
            ice: isFood ? '' : custom.ice,
            toppings: isFood ? [] : custom.toppings,
            note: buildMergedToppingNote(isFood ? [] : custom.toppings, ''),
            isOrderMatch: true,
          });
          if (extractedItems.length >= 3) break;
        }
      }
    }

    // Nếu vẫn chưa có món cụ thể, gợi ý theo sở thích tổng quát (bán chạy, thanh mát)
    if (extractedItems.length === 0) {
      if (lower.includes('ít ngọt') || lower.includes('thanh mát') || lower.includes('trái cây')) {
        activeProducts.filter((p) => p['Loại sản phẩm'] === 'Trà trái cây' || p['Loại sản phẩm'] === 'Trà').slice(0, 3).forEach((p) => {
          extractedItems.push({
            id: p.IDSP,
            name: p['Tên sản phẩm'],
            price: Number(p['Đơn giá']),
            image: p['Hình ảnh'],
            category: p['Loại sản phẩm'],
            quantity: 1,
            size: 'M',
            sugar: '100% đường',
            ice: '100% đá',
            toppings: [],
            note: '',
            isOrderMatch: false,
          });
        });
      } else {
        // Gợi ý các món best sellers
        activeProducts.slice(0, 3).forEach((p) => {
          extractedItems.push({
            id: p.IDSP,
            name: p['Tên sản phẩm'],
            price: Number(p['Đơn giá']),
            image: p['Hình ảnh'],
            category: p['Loại sản phẩm'],
            quantity: 1,
            size: 'M',
            sugar: '100% đường',
            ice: '100% đá',
            toppings: [],
            note: '',
            isOrderMatch: false,
          });
        });
      }
    }

    let replyText = 'Xin chào bạn! H2 MilkTea rất hân hạnh được phục vụ bạn.';
    const hasOrderMatch = extractedItems.some((i) => i.isOrderMatch);
    if (hasOrderMatch) {
      const summary = extractedItems.map((it) => `${it.quantity || 1}x ${it.name}`).join(', ');
      replyText = `Mình đã tìm thấy các món bạn yêu cầu: ${summary}. Bạn có thể nhấn chọn bên dưới để thêm ngay vào giỏ hàng nhé!`;
    } else if (extractedItems.length > 0) {
      const isExplicitOrderRequest = /^(?:cho|thêm|lấy|gọi|đặt|muốn\s+gọi)\s+/i.test(message);
      replyText = isExplicitOrderRequest
        ? 'Xin lỗi bạn, hiện thực đơn quán chưa có món bạn vừa yêu cầu. Mình gợi ý một số đồ uống hiện có tại H2 MilkTea để bạn tham khảo nhé!'
        : 'Dưới đây là một số món gợi ý hiện có tại H2 MilkTea để bạn tham khảo nhé!';
    }

    const finalIntent = hasOrderMatch ? 'ORDER_ADD' : 'RECOMMENDATION';

    return NextResponse.json({
      success: true,
      message: replyText,
      intent: finalIntent,
      suggestedProducts: extractedItems,
    });
  } catch (error) {
    console.error('Customer chat error:', error);
    return NextResponse.json({
      success: false,
      error: 'Không thể kết nối đến trợ lý ảo. Vui lòng thử lại sau giây lát!',
    }, { status: 500 });
  }
}
