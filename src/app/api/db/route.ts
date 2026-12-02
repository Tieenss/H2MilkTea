import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';
import {
  isAdminRole,
  isInventoryAllowedRole,
  isManagerOrAdminRole,
} from '@/lib/security/apiGuards';

export const dynamic = 'force-dynamic';

interface TableSchema {
  pk: string;
  columns: string[];
  numericCols: string[];
}

const SCHEMAS: Record<string, TableSchema> = {
  HOADON: {
    pk: 'IDHOADON',
    columns: [
      '_RowNumber', 'IDHOADON', 'IDBAN', 'Nhân viên', 'Khách hàng', 'Ngày',
      'Tổng tiền', 'VAT', 'Giảm giá', 'Khách trả', 'Tiền thừa',
      'Ghi chú', 'Trạng thái', 'Trạng thái sự dụng bàn', 'Loại thanh toán', 'Hóa đơn chi tiết'
    ],
    numericCols: ['Tổng tiền', 'VAT', 'Giảm giá', 'Khách trả', 'Tiền thừa']
  },
  HOADONDETAIL: {
    pk: 'IDHOADONDETAIL',
    columns: [
      '_RowNumber', 'IDHOADONDETAIL', 'IDHOADON', 'IDSP', 'Tên sản phẩm',
      'Đơn vị tính', 'Đơn giá', 'Số lượng', 'Thành tiền', 'Ghi chú'
    ],
    numericCols: ['Đơn giá', 'Số lượng', 'Thành tiền']
  },
  KHACHHANG: {
    pk: 'IDKHACHHANG',
    columns: [
      '_RowNumber', 'IDKHACHHANG', 'Tên khách hàng', 'Số điện thoại', 'Email',
      'Địa chỉ', 'Ngày sinh', 'Giới tính', 'Loại khách hàng', 'Điểm tích lũy',
      'Tổng chi tiêu', 'Lần mua cuối', 'Ghi chú', 'Trạng thái', 'Ngày tạo',
      'Ngày cập nhật', 'Hóa đơn liên quan', 'Ưu đãi hiện tại'
    ],
    numericCols: ['Điểm tích lũy', 'Tổng chi tiêu']
  },
  NGUYENLIEU: {
    pk: 'IDNguyenLieu',
    columns: [
      '_RowNumber', 'IDNguyenLieu', 'Tên nguyên liệu', 'Đơn vị tính', 'Ghi chú',
      'Số lượng cảnh báo', 'Đơn vị cơ sở', 'Hệ số quy đổi'
    ],
    numericCols: ['Số lượng cảnh báo', 'Hệ số quy đổi']
  },
  CAUHINH: {
    pk: 'IDCauHinh',
    columns: [
      '_RowNumber', 'IDCauHinh', 'IDSP', 'IDNguyenLieu', 'Tên sản phẩm',
      'Tên nguyên liệu', 'Số lượng cần', 'Đơn vị sử dụng', 'Đơn vị gốc',
      'Hệ số quy đổi', 'Số lượng quy đổi', 'Ghi chú', 'Trạng thái',
      'Ngày tạo', 'Ngày cập nhật', 'Loại cấu hình'
    ],
    numericCols: ['Số lượng cần', 'Hệ số quy đổi', 'Số lượng quy đổi']
  },
  DSNV: {
    pk: 'username',
    columns: [
      '_RowNumber', 'username', 'password', 'Họ và Tên', 'Chức vụ', 'Phòng',
      'Phân quyền', 'Email', 'Image', 'Quyền View', 'Số điện thoại', 'Địa chỉ',
      'Ngày sinh', 'Ngày vào làm', 'Ghi chú'
    ],
    numericCols: []
  },
  DSBAN: {
    pk: 'IDBAN',
    columns: [
      '_RowNumber', 'IDBAN', 'Tên bàn', 'Sức chứa tối đa', 'Trạng thái', 'Lịch sử  bàn', 'Khu vực'
    ],
    numericCols: ['Sức chứa tối đa']
  },
  DMHH: {
    pk: 'IDSP',
    columns: [
      '_RowNumber', 'IDSP', 'Tên sản phẩm', 'Hình ảnh', 'Loại sản phẩm',
      'Đơn vị tính', 'Giá vốn', 'Đơn giá', 'Mô tả', 'Trạng thái', 'Lịch sử bán'
    ],
    numericCols: ['Giá vốn', 'Đơn giá']
  },
  NHAPXUATKHO: {
    pk: 'IDGiaoDich',
    columns: [
      'IDGiaoDich', 'LoaiGiaoDich', 'NgayGiaoDich', 'NhaCungCap', 'NhanVienThucHien',
      'GhiChu', 'TongTien', 'TrangThai', 'ChiTiet'
    ],
    numericCols: ['TongTien']
  },
  KIEMKEKHO: {
    pk: 'IDKiemKe',
    columns: [
      'IDKiemKe', 'NgayKiemKe', 'LoaiKiemKe', 'NhanVienThucHien', 'TrangThai',
      'GhiChu', 'TongMatHang', 'TongGiaTri', 'ChiTiet'
    ],
    numericCols: ['TongMatHang', 'TongGiaTri']
  },
  NHACUNGCAP: {
    pk: 'IDNhaCungCap',
    columns: [
      'IDNhaCungCap', 'TenNhaCungCap', 'MaSoThue', 'DiaChi', 'SoDienThoai', 'Email',
      'NguoiDaiDien', 'SoDienThoaiLienHe', 'EmailLienHe', 'NgayHopTac', 'TrangThai',
      'GhiChu', 'DanhGia', 'ThoiGianGiaoHang', 'PhuongThucThanhToan', 'LichSuDatHang'
    ],
    numericCols: ['DanhGia']
  }
};

function sanitizePayload(tableName: string, record: any): Record<string, any> {
  const schema = SCHEMAS[tableName];
  if (!schema) return record;

  const sanitized: Record<string, any> = {};
  for (const col of schema.columns) {
    if (record[col] !== undefined) {
      if (schema.numericCols.includes(col)) {
        sanitized[col] = record[col] === null || record[col] === '' ? 0 : Number(record[col]) || 0;
      } else {
        sanitized[col] = record[col];
      }
    }
  }

  // Ensure PK is preserved
  if (record[schema.pk]) {
    sanitized[schema.pk] = String(record[schema.pk]);
  }

  // Fix table-specific discrepancies
  if (tableName === 'HOADON') {
    sanitized.IDBAN = sanitized.IDBAN || record['Bàn'] || 'BAN001';
    sanitized['Trạng thái sự dụng bàn'] = sanitized['Trạng thái sự dụng bàn'] || record['Trạng thái sử dụng bàn'] || 'Đã trả bàn';
  }

  return sanitized;
}

// GET: Lấy danh sách bản ghi của một bảng từ Supabase Cloud (yêu cầu đăng nhập)
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập để truy cập dữ liệu.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const table = searchParams.get('table');
    const fieldsMode = searchParams.get('fields');

    if (!table || !SCHEMAS[table]) {
      return NextResponse.json({ success: false, error: 'Tên bảng không hợp lệ hoặc không được phép' }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Chưa cấu hình Supabase Admin' }, { status: 503 });
    }

    // Bảo mật P0-SEC-03: Không bao giờ trả về cột password của bảng DSNV qua API GET
    let { data, error } = await supabase.from(table).select('*');
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (table === 'DSNV' && Array.isArray(data)) {
      // Chế độ minimal chỉ trả danh bạ tên hiển thị cho các màn hình lọc/báo cáo (không lộ PII/password/username/Phân quyền)
      if (fieldsMode === 'minimal') {
        const minimalRows = data.map((row: any, idx: number) => ({
          id: String(row?._RowNumber ?? idx + 1),
          'Họ và Tên': row?.['Họ và Tên'] || 'Nhân viên',
          'Chức vụ': row?.['Chức vụ'] || '',
        }));
        return NextResponse.json({ success: true, data: minimalRows });
      }

      const roleInfo = await getStaffRole(supabase, staff);
      if (!isManagerOrAdminRole(roleInfo)) {
        const staffUsername = String(staff.user_metadata?.username || '').toLowerCase().trim();
        const staffEmail = String(staff.email || '').toLowerCase().trim();
        const staffPrefix = staffEmail.includes('@') ? staffEmail.split('@')[0] : staffEmail;

        data = data.filter((row: any) => {
          const rowUser = String(row?.username || '').toLowerCase().trim();
          const rowEmail = String(row?.Email || row?.email || '').toLowerCase().trim();
          return (
            (staffUsername && rowUser === staffUsername) ||
            (staffPrefix && rowUser === staffPrefix) ||
            (staffEmail && rowEmail === staffEmail)
          );
        });
      }

      data = data.map((row: any) => {
        const safeRow = { ...row };
        delete safeRow.password;
        return safeRow;
      });
    }

    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error('API /api/db GET error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

// POST: Thực hiện create, update, delete đồng bộ xuống Supabase Cloud
export async function POST(request: NextRequest) {
  try {
    // 1. Bảo mật P0-SEC-03: Bắt buộc kiểm tra phiên nhân viên đăng nhập cho các thao tác ghi
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Bạn cần đăng nhập để thực hiện thao tác này.' }, { status: 401 });
    }

    const body = await request.json();
    const { table, action, data } = body;

    if (!table || !SCHEMAS[table]) {
      return NextResponse.json({ success: false, error: 'Tên bảng không hợp lệ' }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Chưa cấu hình Supabase Admin' }, { status: 503 });
    }

    // 2. Phân quyền RBAC theo từng bảng & thao tác
    const act = String(action || '').toLowerCase();
    const staffRole = await getStaffRole(supabase, staff);
    const isCreate = ['create', 'add', 'insert'].includes(act);
    const isUpdate = ['update', 'edit', 'modify'].includes(act);
    const isDelete = ['delete', 'remove'].includes(act);

    if (table === 'DSNV' && !isManagerOrAdminRole(staffRole)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản trị viên (Admin) hoặc Quản lý mới có quyền quản lý nhân sự.' },
        { status: 403 }
      );
    }

    if ((table === 'DMHH' || table === 'CAUHINH') && !isManagerOrAdminRole(staffRole)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền chỉnh sửa thực đơn và định mức.' },
        { status: 403 }
      );
    }

    if (
      ['NGUYENLIEU', 'NHACUNGCAP', 'NHAPXUATKHO', 'KIEMKEKHO'].includes(table) &&
      !isInventoryAllowedRole(staffRole)
    ) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản lý, Admin hoặc Thủ kho mới có quyền thao tác dữ liệu kho.' },
        { status: 403 }
      );
    }

    if (table === 'DSBAN' && (isCreate || isDelete) && !isManagerOrAdminRole(staffRole)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản lý hoặc Admin mới có quyền thêm/xóa bàn.' },
        { status: 403 }
      );
    }

    if (
      (table === 'KHACHHANG' || table === 'HOADONDETAIL') &&
      isDelete &&
      !isManagerOrAdminRole(staffRole)
    ) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản lý hoặc Admin mới có quyền xóa dữ liệu này.' },
        { status: 403 }
      );
    }

    // 3. Bảo mật chống thất thoát: Chỉ Quản lý hoặc Admin mới có quyền hủy/xóa hóa đơn (HOADON)
    if (table === 'HOADON' && isDelete && !isManagerOrAdminRole(staffRole)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền hủy hóa đơn.',
        },
        { status: 403 }
      );
    }

    if (table === 'HOADON' && isUpdate) {
      const nextStatus = String(data?.['Trạng thái'] ?? '').toLowerCase();
      if (
        (nextStatus.includes('hủy') ||
          nextStatus.includes('huy') ||
          nextStatus.includes('cancel') ||
          nextStatus.includes('void')) &&
        !isManagerOrAdminRole(staffRole)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền hủy hóa đơn.',
          },
          { status: 403 }
        );
      }
    }

    const schema = SCHEMAS[table];
    const pk = schema.pk;

    if (['create', 'add', 'insert'].includes(act)) {
      const cleanData = sanitizePayload(table, data);
      let currentPayload = { ...cleanData };
      let resData: any = null;
      let error: any = null;

      for (let attempt = 0; attempt < 4; attempt++) {
        const res =
          table === 'DSNV'
            ? await supabase.from(table).upsert([currentPayload], { onConflict: pk }).select()
            : await supabase.from(table).insert([currentPayload]).select();
        resData = res.data;
        error = res.error;

        if (!error) break;

        const colMatch = error.message?.match(/Could not find the '([^']+)' column/i);
        if (colMatch && colMatch[1] && colMatch[1] in currentPayload) {
          delete currentPayload[colMatch[1]];
          continue;
        }
        if (error.message?.includes('Khu vực') && 'Khu vực' in currentPayload) {
          delete currentPayload['Khu vực'];
          continue;
        }
        break;
      }

      if (error) {
        console.warn(`Supabase ${table} insert warning:`, error.message);
        return NextResponse.json(
          { success: false, error: `Lỗi thêm dữ liệu vào bảng ${table}: ${error.message}` },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, data: resData });
    }

    if (['update', 'edit', 'modify'].includes(act)) {
      const cleanData = sanitizePayload(table, data);
      const targetId = data[pk] || data.id || (table === 'HOADON' ? data.IDHD : undefined) || (table === 'KHACHHANG' ? (data.IDKH || data.IDKHACHHANG) : undefined);
      
      if (!targetId) {
        return NextResponse.json({ success: false, error: 'Thiếu ID để cập nhật' }, { status: 400 });
      }

      // Nếu cập nhật DSNV mà password để trống thì không ghi đè mất password cũ trên DB
      if (table === 'DSNV' && (!cleanData.password || String(cleanData.password).trim() === '')) {
        delete cleanData.password;
      } else if (table === 'DSNV' && cleanData.password && String(cleanData.password).trim().length >= 6) {
        // Đồng bộ cập nhật mật khẩu lên Supabase Auth nếu có đổi mật khẩu
        try {
          const cleanUser = String(targetId).trim().toLowerCase();
          const authEmail = cleanUser.includes('@') ? cleanUser : `${cleanUser}@h2.com`;
          const { data: listData } = await supabase.auth.admin.listUsers({ perPage: 1000 });
          const matchedAuth = listData?.users?.find(
            (u: any) => String(u.email || '').toLowerCase() === authEmail
          );
          if (matchedAuth) {
            await supabase.auth.admin.updateUserById(matchedAuth.id, {
              password: String(cleanData.password),
            });
          }
        } catch (syncAuthErr) {
          console.warn('Không thể đồng bộ mật khẩu mới sang Supabase Auth:', syncAuthErr);
        }
      }

      let currentPayload = { ...cleanData };
      let resData: any = null;
      let error: any = null;

      for (let attempt = 0; attempt < 4; attempt++) {
        const res = await supabase.from(table).update(currentPayload).eq(pk, targetId).select();
        resData = res.data;
        error = res.error;

        if (!error) break;

        const colMatch = error.message?.match(/Could not find the '([^']+)' column/i);
        if (colMatch && colMatch[1] && colMatch[1] in currentPayload) {
          delete currentPayload[colMatch[1]];
          continue;
        }
        if (error.message?.includes('Khu vực') && 'Khu vực' in currentPayload) {
          delete currentPayload['Khu vực'];
          continue;
        }
        break;
      }

      if (error) {
        console.warn(`Supabase ${table} update warning:`, error.message);
        return NextResponse.json(
          { success: false, error: `Lỗi cập nhật bảng ${table}: ${error.message}` },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, data: resData });
    }

    if (['delete', 'remove'].includes(act)) {
      const targetId = data[pk] || data.id || (table === 'HOADON' ? data.IDHD : undefined) || (table === 'KHACHHANG' ? (data.IDKH || data.IDKHACHHANG) : undefined);
      
      if (!targetId) {
        return NextResponse.json({ success: false, error: 'Thiếu ID để xóa' }, { status: 400 });
      }

      // 🛡️ BẢO VỆ CHỐNG THẤT THOÁT HÓA ĐƠN:
      // Mặc định chuyển sang lưu trữ vết kiểm toán (Soft Cancel / Audit Trail) để chủ quán & kế toán đối soát.
      // Chỉ cho phép xóa cứng (forceHardDelete === true) khi người thực hiện là Quản trị viên (Admin) dọn dữ liệu test.
      if (table === 'HOADON') {
        if (data?.forceHardDelete === true) {
          if (!isAdminRole(staffRole)) {
            return NextResponse.json({
              success: false,
              error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa cứng hóa đơn.'
            }, { status: 403 });
          }
          // Cho phép đi tiếp xuống lệnh DELETE vật lý bên dưới
        } else {
          const cancelReason = data.cancel_reason || data['Lý do hủy'] || data['Ghi chú'] || 'Quản lý yêu cầu hủy hóa đơn';
          const cancelledBy = data.cancelled_by || data['Người hủy'] || 'Quản lý';
          const cancelNote = `[ĐÃ HỦY] ${cancelReason} (Bởi: ${cancelledBy} lúc ${new Date().toLocaleString('vi-VN')})`;

          const { error: cancelError } = await supabase
            .from('HOADON')
            .update({
              'Trạng thái': 'Đã hủy',
              'Ghi chú': cancelNote
            })
            .eq(pk, targetId);

          if (cancelError) {
            console.warn('Supabase HOADON soft delete warning:', cancelError.message);
            return NextResponse.json({ success: false, error: cancelError.message }, { status: 400 });
          }

          return NextResponse.json({
            success: true,
            softDeleted: true,
            message: 'Hóa đơn đã được lưu trữ an toàn dưới dạng Đã hủy để chống thất thoát.'
          });
        }
      }

      // Xóa giỏ hàng nháp nếu xóa bàn
      if (table === 'DSBAN') {
        await supabase.from('pos_cart_drafts').delete().eq('table_id', targetId);
      }

      const { error } = await supabase.from(table).delete().eq(pk, targetId);
      if (error) {
        console.warn(`Supabase ${table} delete warning:`, error.message);
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Action ${action} không hỗ trợ` }, { status: 400 });
  } catch (error: any) {
    console.error('API /api/db POST error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}
