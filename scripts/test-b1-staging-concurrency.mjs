import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { checkEnv } from './check-env.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const env = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

async function run() {
  checkEnv();

  const envLocal = loadEnvFile(path.join(rootDir, '.env.local'));
  const envBase = loadEnvFile(path.join(rootDir, '.env'));
  const merged = { ...envBase, ...envLocal, ...process.env };

  const url = merged.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = merged.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('❌ Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const sb = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const stamp = Date.now();
  const srcTableId = `BAN_B1_SRC_${stamp}`;
  const dstTableId = `BAN_B1_DST_${stamp}`;
  const dstTableName = `Bàn Đích B1 (${stamp})`;
  const trackingToken = `tok_b1_${stamp}_${'a'.repeat(24)}`;
  const idempA = `b1_concurrent_a_${stamp}`;
  const idempB = `b1_concurrent_b_${stamp}`;
  const invA = `INV_B1_A_${stamp}`;
  const invB = `INV_B1_B_${stamp}`;
  let createdOrderId = null;

  try {
    console.log('1️⃣ Seeding temporary STAGING test tables, draft and QR order...');
    const { error: tblErr } = await sb.from('DSBAN').insert([
      { IDBAN: srcTableId, 'Tên bàn': `Bàn Nguồn B1 (${stamp})`, 'Trạng thái': 'Đang sử dụng', 'Sức chứa tối đa': 4 },
      { IDBAN: dstTableId, 'Tên bàn': dstTableName, 'Trạng thái': 'Trống', 'Sức chứa tối đa': 4 },
    ]);
    if (tblErr) throw new Error(`Seed DSBAN failed: ${tblErr.message}`);

    const { error: draftErr } = await sb.from('pos_cart_drafts').insert({
      table_id: srcTableId,
      cart: [{ id: 'SP_TEST', name: 'Trà sữa Test B1', price: 30000, quantity: 1 }],
      version: 1,
      updated_at: new Date().toISOString(),
    });
    if (draftErr) throw new Error(`Seed pos_cart_drafts failed: ${draftErr.message}`);

    const { data: orderRow, error: orderErr } = await sb
      .from('pos_orders')
      .insert({
        source: 'QR_TABLE',
        table_id: srcTableId,
        table_name: `Bàn Nguồn B1 (${stamp})`,
        employee: 'Khách QR',
        items: [{ productId: 'SP_TEST', productName: 'Trà sữa Test B1', unitPrice: 30000, quantity: 1 }],
        subtotal: 30000,
        vat_amount: 0,
        total_amount: 30000,
        order_status: 'accepted',
        kitchen_status: 'preparing',
        payment_status: 'unpaid',
        tracking_token: trackingToken,
        idempotency_key: `qr_b1_${stamp}`,
      })
      .select('id')
      .single();
    if (orderErr || !orderRow) throw new Error(`Seed pos_orders failed: ${orderErr?.message}`);
    createdOrderId = orderRow.id;

    console.log('2️⃣ Testing RPC pos_transfer_table_cart updates both table_id and table_name...');
    const transferRes = await sb.rpc('pos_transfer_table_cart', {
      p_source_table_id: srcTableId,
      p_target_table_id: dstTableId,
      p_staff_id: null,
    });
    if (transferRes.error || !transferRes.data?.success) {
      throw new Error(`Transfer RPC failed: ${transferRes.error?.message || transferRes.data?.error}`);
    }

    const { data: movedOrder, error: movedErr } = await sb
      .from('pos_orders')
      .select('table_id, table_name')
      .eq('id', createdOrderId)
      .single();
    if (movedErr) throw movedErr;
    if (movedOrder.table_id !== dstTableId || movedOrder.table_name !== dstTableName) {
      throw new Error(
        `R-05 FAILED: Expected table_id=${dstTableId}, table_name=${dstTableName}, got ${JSON.stringify(movedOrder)}`
      );
    }
    console.log(`   ✅ pos_orders moved cleanly: table_id=${movedOrder.table_id}, table_name="${movedOrder.table_name}"`);

    console.log('3️⃣ Firing 2 CONCURRENT pos_pay_order calls with DIFFERENT invoiceId & idempotency_key...');
    const makePayPayload = (invoiceId, idempKey) => ({
      idempotency_key: idempKey,
      table_id: dstTableId,
      linked_order_ids: [createdOrderId],
      invoice: {
        IDHOADON: invoiceId,
        IDBAN: dstTableId,
        'Nhân viên': 'Tester B1',
        'Khách hàng': 'Khách lẻ',
        'Tổng tiền': 30000,
        VAT: 0,
        'Giảm giá': 0,
        'Khách trả': 30000,
        'Tiền thừa': 0,
        'Trạng thái': 'Đã thanh toán',
        'Trạng thái sự dụng bàn': 'Đã trả bàn',
        'Loại thanh toán': 'Tiền mặt',
        'Hóa đơn chi tiết': `${invoiceId}_SP_TEST_1`,
      },
      details: [
        {
          IDHOADONDETAIL: `${invoiceId}_SP_TEST_1`,
          IDSP: 'SP_TEST',
          'Tên sản phẩm': 'Trà sữa Test B1',
          'Đơn vị tính': 'Ly',
          'Đơn giá': 30000,
          'Số lượng': 1,
          'Thành tiền': 30000,
          'Ghi chú': '',
        },
      ],
    });

    const [resA, resB] = await Promise.all([
      sb.rpc('pos_pay_order', { payload: makePayPayload(invA, idempA) }),
      sb.rpc('pos_pay_order', { payload: makePayPayload(invB, idempB) }),
    ]);

    console.log('   Call A result:', resA.error || resA.data);
    console.log('   Call B result:', resB.error || resB.data);

    const { data: createdInvoices, error: invCheckErr } = await sb
      .from('HOADON')
      .select('IDHOADON, idempotency_key')
      .in('IDHOADON', [invA, invB]);
    if (invCheckErr) throw invCheckErr;

    if (!createdInvoices || createdInvoices.length !== 1) {
      throw new Error(
        `R-02 CONCURRENCY FAILED: Expected EXACTLY 1 HOADON, found ${createdInvoices?.length ?? 0}: ${JSON.stringify(createdInvoices)}`
      );
    }

    const { data: finalOrder, error: finalOrderErr } = await sb
      .from('pos_orders')
      .select('order_status, kitchen_status, payment_status, invoice_id')
      .eq('id', createdOrderId)
      .single();
    if (finalOrderErr) throw finalOrderErr;

    if (
      finalOrder.payment_status !== 'paid' ||
      finalOrder.order_status !== 'completed' ||
      finalOrder.kitchen_status !== 'served'
    ) {
      throw new Error(`R-01 STATUS FAILED: Expected paid/completed/served, got ${JSON.stringify(finalOrder)}`);
    }

    console.log('   ✅ EXACTLY 1 HOADON created:', createdInvoices[0].IDHOADON);
    console.log('   ✅ pos_orders status synced atomically:', finalOrder);
    console.log('\n🎉 LIVE STAGING B1 CONCURRENCY TEST PASSED!');
  } finally {
    console.log('4️⃣ Cleaning up temporary STAGING test records...');
    await sb.from('HOADONDETAIL').delete().in('IDHOADON', [invA, invB]);
    await sb.from('HOADON').delete().in('IDHOADON', [invA, invB]);
    if (createdOrderId) await sb.from('pos_orders').delete().eq('id', createdOrderId);
    await sb.from('pos_cart_drafts').delete().in('table_id', [srcTableId, dstTableId]);
    await sb.from('DSBAN').delete().in('IDBAN', [srcTableId, dstTableId]);
  }
}

run().catch((err) => {
  console.error('\n❌ B1 STAGING VERIFICATION FAILED:', err.message || err);
  process.exit(1);
});
