import { NextRequest, NextResponse } from 'next/server';
import menuData from '@/data/DMHH.json';
import tableData from '@/data/DSBAN.json';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';
import { normalizeSearchText, toActiveCatalog } from '@/lib/ai/catalog';
import { processAiPipeline } from '@/lib/ai/pipeline';
import { mergeServerAndClientTables } from '@/lib/ai/table';
import { setLiveRagSnapshot, type ProjectKnowledgeChunk } from '@/lib/ai/ragEngine';
import {
  DEFAULT_AI_AGENT_PERMISSIONS,
  normalizeAiAgentPermissions,
  type AIAgentPermissions,
} from '@/lib/ai/permissions';
import { isServerModuleEnabled } from '@/lib/settings/serverFeatureFlags';

export async function POST(request: NextRequest) {
  const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
  if (!staff) {
    return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  try {
    const body = await request.json() as {
      message?: unknown;
      history?: unknown;
      table?: unknown;
      cart?: unknown;
      tableCarts?: unknown;
      pathname?: unknown;
      pageContext?: unknown;
      tables?: unknown;
    };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      return NextResponse.json({ success: false, error: 'Cần nhập câu lệnh món.' }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();
    if (supabase && !(await isServerModuleEnabled(supabase, 'module_ai_suite'))) {
      return NextResponse.json(
        { success: false, error: 'Hệ sinh thái Trợ lý ảo AI hiện đang được Admin tạm tắt.' },
        { status: 403 }
      );
    }

    // 1. Kiểm tra setting bật/tắt toàn hệ thống, maxItemQuantity, FAQ, Alias và RAG Chunks tùy biến của quán
    let customFaqs: any = null;
    let customAliases: Record<string, string> | undefined = undefined;
    let customRagChunks: ProjectKnowledgeChunk[] | null = null;
    let maxItemQuantity = 10;
    let agentPermissions: AIAgentPermissions = { ...DEFAULT_AI_AGENT_PERMISSIONS };

    if (supabase) {
      const [settingRes, aiConfigRes, faqRes, aliasRes, ragRes] = await Promise.all([
        supabase.from('app_settings').select('value').eq('key', 'ai_assistant_enabled').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'ai_assistant_settings').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_faq').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_aliases').maybeSingle(),
        supabase.from('app_settings').select('value').eq('key', 'store_custom_rag_chunks').maybeSingle(),
      ]);

      const aiConfigVal =
        aiConfigRes.data && typeof aiConfigRes.data.value === 'object' && aiConfigRes.data.value !== null
          ? (aiConfigRes.data.value as {
              enabled?: unknown;
              maxItemQuantity?: unknown;
              agentPermissions?: unknown;
            })
          : null;

      if (aiConfigVal?.enabled === false || (settingRes.data && settingRes.data.value === false)) {
        return NextResponse.json({ success: false, error: 'Chatbot đang được Admin tắt.' }, { status: 403 });
      }

      if (typeof aiConfigVal?.maxItemQuantity === 'number' && Number.isFinite(aiConfigVal.maxItemQuantity)) {
        maxItemQuantity = Math.max(1, Math.min(Math.round(aiConfigVal.maxItemQuantity), 100));
      }

      agentPermissions = normalizeAiAgentPermissions(aiConfigVal?.agentPermissions);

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

    // 2. Lấy thông tin phân quyền nhân viên
    const { role: staffRole, isAdmin } = await getStaffRole(supabase, staff);

    // 3. Tải danh mục món ăn (DMHH)
    const { data: liveProducts } = supabase
      ? await supabase.from('DMHH').select('IDSP, "Tên sản phẩm", "Đơn giá", "Trạng thái", "Loại sản phẩm", "Đơn vị tính"')
      : { data: null };
    const rawProducts = liveProducts?.length ? liveProducts : menuData;
    const activeCatalogProducts = toActiveCatalog(rawProducts);

    // Đồng bộ snapshot live catalog vào RAG Engine (TTL 60s) để giá/menu mới phản ánh tức thì
    setLiveRagSnapshot({ catalog: rawProducts as Array<Record<string, any>> });

    if (activeCatalogProducts.length === 0) {
      return NextResponse.json({ success: false, error: 'Chưa tải được danh sách món đang bán.' }, { status: 503 });
    }

    // 4. Tải danh sách bàn (DSBAN) — dùng DB làm nguồn sự thật, hợp nhất an toàn với body.tables từ client
    const { data: liveTables } = supabase
      ? await supabase.from('DSBAN').select('IDBAN, "Tên bàn", "Trạng thái", "Sức chứa tối đa", "Khu vực"')
      : { data: null };
    const rawTables = liveTables?.length ? liveTables : tableData;
    const { activeTables: tables, inactiveTables } = mergeServerAndClientTables(
      rawTables as Array<Record<string, any>>,
      body.tables
    );

    // 4.5. Tải live BOM (CAUHINH + NGUYENLIEU) khi câu hỏi liên quan đến định mức / nguyên liệu / BOM
    let liveBomRows: Array<Record<string, any>> | null = null;
    const normMessage = normalizeSearchText(message);
    if (supabase && /(dinh muc|nguyen lieu|tru kho|bom|cauhinh|cong thuc kho)/i.test(normMessage)) {
      const [bomRes, nvlRes] = await Promise.all([
        supabase.from('CAUHINH').select('*').limit(500),
        supabase.from('NGUYENLIEU').select('IDNguyenLieu, "Tên nguyên liệu", "Đơn vị tính"').limit(500),
      ]);
      if (Array.isArray(bomRes.data) && bomRes.data.length > 0) {
        liveBomRows = bomRes.data as Array<Record<string, any>>;
      }
      setLiveRagSnapshot({
        bomRows: liveBomRows,
        ingredients: Array.isArray(nvlRes.data) ? (nvlRes.data as Array<Record<string, any>>) : undefined,
      });
    }

    // 5. Thực thi qua AI Pipeline an toàn
    const history = Array.isArray(body.history)
      ? body.history.filter((turn): turn is { role: 'user' | 'assistant'; content: string } => (
          typeof turn === 'object' && turn !== null
          && ((turn as any).role === 'user' || (turn as any).role === 'assistant')
          && typeof (turn as any).content === 'string'
        )).slice(-6)
      : [];

    // Lấy bản đồ giỏ hàng theo bàn (từ POS client hoặc fallback từ pos_cart_drafts trên DB)
    let tableCarts: Record<string, unknown[]> | undefined =
      body.tableCarts && typeof body.tableCarts === 'object' && !Array.isArray(body.tableCarts)
        ? (body.tableCarts as Record<string, unknown[]>)
        : undefined;

    if (supabase && (!tableCarts || Object.keys(tableCarts).length === 0)) {
      try {
        const { data: draftsData } = await supabase
          .from('pos_cart_drafts')
          .select('table_id, cart')
          .limit(100);
        if (Array.isArray(draftsData) && draftsData.length > 0) {
          const draftMap: Record<string, unknown[]> = {};
          for (const d of draftsData as Array<{ table_id?: string; cart?: unknown }>) {
            if (d.table_id && Array.isArray(d.cart) && d.cart.length > 0) {
              draftMap[String(d.table_id)] = d.cart;
            }
          }
          if (Object.keys(draftMap).length > 0) {
            tableCarts = draftMap;
          }
        }
      } catch {
        // Bỏ qua nếu không đọc được pos_cart_drafts
      }
    }

    const result = await processAiPipeline({
      rawMessage: message,
      history,
      currentTable: typeof body.table === 'string' ? body.table : undefined,
      currentCart: Array.isArray(body.cart) ? body.cart : undefined,
      tableCarts,
      currentRoute: typeof body.pathname === 'string' ? body.pathname : undefined,
      pageContext: typeof body.pageContext === 'string' ? body.pageContext : undefined,
      staff: {
        id: staff.id,
        name: staff.name,
        role: staffRole,
        isAdmin,
      },
      catalog: activeCatalogProducts,
      tables,
      inactiveTables,
      customFaqs,
      customAliases,
      customRagChunks,
      liveBomRows,
      maxItemQuantity,
      agentPermissions,
      supabaseAdmin: supabase,
      apiKey,
    });

    if (!result.success && result.error) {
      return NextResponse.json(
        { success: false, error: result.error, message: result.message },
        { status: 429 }
      );
    }

    return NextResponse.json({
      success: true,
      action: result.action,
      targetTable: result.targetTable,
      sourceTable: result.sourceTable,
      transferIntent: result.transferIntent,
      items: result.items,
      operations: result.operations,
      message: result.message,
      logId: result.logId,
      source: result.source,
      isBlocked: result.isBlocked,
      blockedReason: result.blockedReason,
      disambiguation: result.disambiguation,
      cartDiff: result.cartDiff,
    });
  } catch (error) {
    console.error('Gemini POS chat pipeline failed:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Không thể xử lý câu lệnh AI.' },
      { status: 500 },
    );
  }
}
