import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { isServerModuleEnabled } from '@/lib/settings/serverFeatureFlags';

export async function POST(request: NextRequest) {
  try {
    const supabase = createAdminSupabaseClient();
    if (supabase && !(await isServerModuleEnabled(supabase, 'module_qr_order'))) {
      return NextResponse.json(
        { success: false, error: 'Phân hệ gọi món & phục vụ qua mã QR hiện đang tạm tắt.' },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => ({}));
    const tableId = String(body.tableId || '').trim();
    const tableName = String(body.tableName || tableId || 'Bàn').trim();
    const requestType = String(body.requestType || 'Gọi phục vụ chung').trim();

    if (!tableId) {
      return NextResponse.json({ success: false, error: 'Thiếu thông tin bàn.' }, { status: 400 });
    }

    if (supabase) {
      // Broadcast realtime đến tất cả các máy POS và thiết bị nhân viên
      try {
        const channel = supabase.channel('staff-service-calls');
        await new Promise<void>((resolve) => channel.subscribe((status) => { if (status === 'SUBSCRIBED') resolve(); }));
        await channel.send({
          type: 'broadcast',
          event: 'service-call',
          payload: {
            tableId,
            tableName,
            requestType,
            timestamp: new Date().toISOString(),
          },
        });
        await supabase.removeChannel(channel);

        const globalSyncChannel = supabase.channel('h2:global-pos-sync');
        await new Promise<void>((resolve) => {
          const t = setTimeout(() => resolve(), 1000);
          globalSyncChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              clearTimeout(t);
              resolve();
            }
          });
        });
        await globalSyncChannel.send({
          type: 'broadcast',
          event: 'service_call',
          payload: {
            tableId,
            tableName,
            message: requestType,
            timestamp: new Date().toISOString(),
          },
        });
        await supabase.removeChannel(globalSyncChannel);
      } catch (broadcastErr) {
        console.warn('Broadcast service call failed:', broadcastErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Đã gửi yêu cầu "${requestType}" tới nhân viên quầy POS.`,
    });
  } catch (err: any) {
    console.error('Service call exception:', err);
    return NextResponse.json({ success: false, error: 'Lỗi server khi gửi yêu cầu.' }, { status: 500 });
  }
}
