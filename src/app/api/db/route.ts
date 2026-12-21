import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';
import { isAdminRole, isKitchenOnlyRole, isPendingOrGuestRole, normalizeRoleName } from '@/lib/auth/rbac';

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
      '_RowNumber', 'IDHOADON', 'IDBAN', 'Nhân viên', 'Khách hàng', 'Mã khách hàng', 'Ngày',
      'Tạm tính', 'Tổng tiền', 'VAT', 'Giảm giá', 'Khách trả', 'Tiền thừa', 'Tiền nợ',
      'Ghi chú', 'Trạng thái', 'Trạng thái sự dụng bàn', 'Trạng thái sử dụng bàn',
      'Loại thanh toán', 'Hóa đơn chi tiết', 'Lý do hủy', 'Người hủy', 'Thời gian hủy', 'created_at'
    ],
    numericCols: ['Tạm tính', 'Tổng tiền', 'VAT', 'Giảm giá', 'Khách trả', 'Tiền thừa', 'Tiền nợ']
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
      'Tổng chi tiêu', 'Công nợ', 'Lịch sử mua hàng', 'Lần mua cuối', 'Ghi chú', 'Trạng thái', 'Ngày tạo',
      'Ngày cập nhật', 'Hóa đơn liên quan', 'Ưu đãi hiện tại', 'created_at'
    ],
    numericCols: ['Điểm tích lũy', 'Tổng chi tiêu', 'Công nợ']
  },
  NGUYENLIEU: {
    pk: 'IDNguyenLieu',
    columns: [
      '_RowNumber', 'IDNguyenLieu', 'Tên nguyên liệu', 'Đơn vị tính', 'Ghi chú',
      'Số lượng tồn', 'Đơn giá nhập gần nhất', 'Số lượng cảnh báo', 'Đơn vị cơ sở', 'Hệ số quy đổi'
    ],
    numericCols: ['Số lượng tồn', 'Đơn giá nhập gần nhất', 'Số lượng cảnh báo', 'Hệ số quy đổi']
  },
  KHO_LEDGER: {
    pk: 'id',
    columns: [
      'id', 'created_at', 'id_nguyen_lieu', 'loai_bien_dong', 'so_luong_thay_doi',
      'ton_truoc', 'ton_sau', 'don_gia', 'ref_type', 'ref_id', 'ghi_chu', 'nhan_vien'
    ],
    numericCols: ['so_luong_thay_doi', 'ton_truoc', 'ton_sau', 'don_gia']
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
      '_RowNumber', 'username', 'Họ và Tên', 'Chức vụ', 'Phòng',
      'Phân quyền', 'Email', 'Image', 'Quyền View', 'Số điện thoại', 'Địa chỉ',
      'Ngày sinh', 'Ngày vào làm', 'Ghi chú'
    ],
    numericCols: []
  },
  DSBAN: {
    pk: 'IDBAN',
    columns: [
      '_RowNumber', 'IDBAN', 'Tên bàn', 'Sức chứa tối đa', 'Trạng thái', 'Lịch sử  bàn', 'Lịch sử bàn', 'Khu vực'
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

const SELF_SERVICE_DSNV_FIELDS = new Set([
  'Họ và Tên',
  'Email',
  'Image',
  'Số điện thoại',
  'Địa chỉ',
  'Ngày sinh',
  'Ghi chú',
]);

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

function isManagerRoleName(role: string): boolean {
  const r = normalizeRoleName(role);
  return ['admin', 'quản trị viên', 'quan tri vien', 'giám đốc', 'giam doc', 'quản lý', 'quan ly', 'manager'].includes(r);
}

// GET: Lấy danh sách bản ghi từ Supabase Cloud (Bắt buộc Auth + RBAC)
export async function GET(request: NextRequest) {
  try {
    // 1. P0-SEC-03 (1.3): Bắt buộc đăng nhập (HTTP 401)
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập để truy cập dữ liệu hệ thống.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const table = searchParams.get('table');

    if (!table || !SCHEMAS[table]) {
      return NextResponse.json({ success: false, error: 'Tên bảng không hợp lệ hoặc không được phép' }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Chưa cấu hình Supabase Admin' }, { status: 503 });
    }

    const staffRole = await getStaffRole(supabase, staff);
    const normalizedRole = normalizeRoleName(staffRole.role);
    const isAdmin = Boolean(staffRole.isAdmin);
    const isAdminOrManager = isAdmin || Boolean(staffRole.isManager) || isManagerRoleName(staffRole.role);
    const isWarehouseStaff = ['thủ kho', 'thu kho'].includes(normalizedRole);
    const isKitchen = !isAdminOrManager && isKitchenOnlyRole(normalizedRole, (staffRole as any).jobTitle);
    const isPending = isPendingOrGuestRole(normalizedRole);

    if (isPending) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản chưa được phê duyệt quyền truy cập dữ liệu.' },
        { status: 403 }
      );
    }

    // 2. Ma trận RBAC cho quyền đọc (GET) đồng bộ với Postgres RLS
    if (table === 'DSNV' && !isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản trị viên (Admin) mới có quyền xem danh sách nhân sự.' },
        { status: 403 }
      );
    }

    if (['KHO_LEDGER', 'NHAPXUATKHO', 'KIEMKEKHO', 'NHACUNGCAP'].includes(table) && !isAdminOrManager && !isWarehouseStaff) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản lý, Admin hoặc Thủ kho mới có quyền xem dữ liệu kho và nhà cung cấp.' },
        { status: 403 }
      );
    }

    if (['HOADON', 'HOADONDETAIL', 'KHACHHANG'].includes(table) && isKitchen) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản Bếp/Pha chế không có quyền xem hóa đơn hoặc dữ liệu khách hàng.' },
        { status: 403 }
      );
    }

    const queryResult = await supabase.from(table).select('*');
    let data = queryResult.data;
    const error = queryResult.error;
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (table === 'DSNV' && Array.isArray(data)) {
      data = data.map((row: any) => {
        const safeRow = { ...row };
        delete safeRow.password;
        return safeRow;
      });
    }

    // 3. Ẩn cột Giá vốn của DMHH với vai trò không phải Admin/Quản lý
    if (table === 'DMHH' && !isAdminOrManager && Array.isArray(data)) {
      data = data.map((row: any) => {
        const safeRow = { ...row };
        delete safeRow['Giá vốn'];
        return safeRow;
      });
    }

    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error('API /api/db GET error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

// POST: Thực hiện create, update, delete đồng bộ xuống Supabase Cloud (Bắt buộc Auth + Ma trận RBAC)
export async function POST(request: NextRequest) {
  try {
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

    const act = String(action || '').toLowerCase().trim();
    const isCreate = ['create', 'add', 'insert'].includes(act);
    const isUpdate = ['update', 'edit', 'modify'].includes(act);
    const isDelete = ['delete', 'remove'].includes(act);

    if (!isCreate && !isUpdate && !isDelete) {
      return NextResponse.json({ success: false, error: `Action ${action} không hỗ trợ` }, { status: 400 });
    }

    const staffRole = await getStaffRole(supabase, staff);
    const normalizedRole = normalizeRoleName(staffRole.role);
    const isAdmin = Boolean(staffRole.isAdmin);
    const isAdminOrManager = isAdmin || Boolean(staffRole.isManager) || isManagerRoleName(staffRole.role);
    const isWarehouseStaff = ['thủ kho', 'thu kho'].includes(normalizedRole);
    const isKitchen = isKitchenOnlyRole(normalizedRole);
    const isPending = isPendingOrGuestRole(normalizedRole);

    if (isPending) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản chưa được phê duyệt quyền thao tác dữ liệu.' },
        { status: 403 }
      );
    }

    const staffUsernameLower = String(
      staffRole.username || staff.user_metadata?.username || (staff.email || '').split('@')[0] || ''
    )
      .toLowerCase()
      .trim();

    // =========================================================================
    // MA TRẬN PHÂN QUYỀN RBAC THEO (TABLE, ACTION)
    // =========================================================================
    let isSelfProfileUpdate = false;

    if (table === 'DSNV') {
      const targetUser = String(data?.username || data?.id || '').trim().toLowerCase();
      if (isUpdate && !isAdminOrManager) {
        // Cho phép nhân viên tự cập nhật thông tin cá nhân trên /profile (nhưng cấm đổi quyền hay sửa người khác)
        const tryingToEscalate =
          (data?.['Phân quyền'] !== undefined &&
            normalizeRoleName(data['Phân quyền']) !== normalizedRole) ||
          data?.['Quyền View'] !== undefined;
        if (!targetUser || targetUser !== staffUsernameLower || tryingToEscalate) {
          return NextResponse.json(
            { success: false, error: 'Chỉ Quản trị viên (Admin) hoặc Quản lý mới có quyền quản lý nhân sự.' },
            { status: 403 }
          );
        }
        isSelfProfileUpdate = true;
      } else if (!isAdminOrManager) {
        return NextResponse.json(
          { success: false, error: 'Chỉ Quản trị viên (Admin) hoặc Quản lý mới có quyền quản lý nhân sự.' },
          { status: 403 }
        );
      } else if (!isAdmin) {
        // Quản lý không được tạo/sửa/xóa tài khoản Admin hoặc nâng quyền thành Admin
        const incomingRole = data?.['Phân quyền'];
        if (isAdminRole(incomingRole, targetUser)) {
          return NextResponse.json(
            { success: false, error: 'Chỉ Quản trị viên (Admin) mới được thao tác trên tài khoản Admin.' },
            { status: 403 }
          );
        }
      }
    } else if (table === 'HOADON' || table === 'HOADONDETAIL') {
      if (isDelete) {
        if (!isAdminOrManager) {
          return NextResponse.json(
            {
              success: false,
              error: 'Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền hủy hóa đơn.',
            },
            { status: 403 }
          );
        }
      } else if (isUpdate) {
        if (!isAdminOrManager) {
          return NextResponse.json(
            {
              success: false,
              error: 'Nhân viên không có quyền chỉnh sửa hóa đơn hoặc chi tiết hóa đơn đã phát hành.',
            },
            { status: 403 }
          );
        }
      } else if (isCreate && isKitchen) {
        return NextResponse.json(
          { success: false, error: 'Tài khoản Bếp/Pha chế không có quyền tạo hóa đơn.' },
          { status: 403 }
        );
      }
    } else if (table === 'DMHH' || table === 'CAUHINH') {
      if (!isAdminOrManager) {
        return NextResponse.json(
          {
            success: false,
            error: 'Chỉ Quản lý hoặc Quản trị viên (Admin) mới được thêm/sửa/xóa thực đơn và định mức BOM.',
          },
          { status: 403 }
        );
      }
    } else if (['NGUYENLIEU', 'NHAPXUATKHO', 'KIEMKEKHO', 'NHACUNGCAP'].includes(table)) {
      if (!isAdminOrManager && !isWarehouseStaff) {
        return NextResponse.json(
          {
            success: false,
            error: 'Chỉ Quản lý, Admin hoặc Thủ kho mới được phép thay đổi dữ liệu kho và nhà cung cấp.',
          },
          { status: 403 }
        );
      }
    } else if (table === 'DSBAN') {
      if ((isCreate || isDelete) && !isAdminOrManager) {
        return NextResponse.json(
          { success: false, error: 'Chỉ Quản lý hoặc Admin mới được thêm/xóa sơ đồ bàn.' },
          { status: 403 }
        );
      }
      if (isUpdate && isKitchen) {
        return NextResponse.json(
          { success: false, error: 'Tài khoản Bếp/Pha chế không có quyền cập nhật trạng thái bàn.' },
          { status: 403 }
        );
      }
    } else if (table === 'KHACHHANG') {
      if (isDelete && !isAdminOrManager) {
        return NextResponse.json(
          { success: false, error: 'Chỉ Quản lý hoặc Admin mới được xóa hồ sơ khách hàng.' },
          { status: 403 }
        );
      }
      if ((isCreate || isUpdate) && isKitchen) {
        return NextResponse.json(
          { success: false, error: 'Tài khoản Bếp/Pha chế không có quyền chỉnh sửa dữ liệu khách hàng.' },
          { status: 403 }
        );
      }
    }

    const schema = SCHEMAS[table];
    const pk = schema.pk;

    if (isCreate) {
      const cleanData = sanitizePayload(table, data);
      const currentPayload = { ...cleanData };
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

    if (isUpdate) {
      let cleanData = sanitizePayload(table, data);
      if (isSelfProfileUpdate && table === 'DSNV') {
        const safeSelfPayload: Record<string, any> = {};
        for (const key of Object.keys(cleanData)) {
          if (SELF_SERVICE_DSNV_FIELDS.has(key)) {
            safeSelfPayload[key] = cleanData[key];
          }
        }
        cleanData = safeSelfPayload;
      }

      const targetId =
        data?.[pk] ||
        data?.id ||
        (table === 'HOADON' ? data?.IDHD : undefined) ||
        (table === 'KHACHHANG' ? data?.IDKH || data?.IDKHACHHANG : undefined);

      if (!targetId) {
        return NextResponse.json({ success: false, error: 'Thiếu ID để cập nhật' }, { status: 400 });
      }

      const currentPayload = { ...cleanData };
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
      if (table === 'DSNV' && Array.isArray(resData)) {
        resData = resData.map((r: any) => {
          const copy = { ...r };
          delete copy.password;
          return copy;
        });
      }
      return NextResponse.json({ success: true, data: resData });
    }

    if (isDelete) {
      const targetId =
        data?.[pk] ||
        data?.id ||
        (table === 'HOADON' ? data?.IDHD : undefined) ||
        (table === 'KHACHHANG' ? data?.IDKH || data?.IDKHACHHANG : undefined);

      if (!targetId) {
        return NextResponse.json({ success: false, error: 'Thiếu ID để xóa' }, { status: 400 });
      }

      if (table === 'HOADON') {
        if (data?.forceHardDelete === true) {
          if (!isAdmin) {
            return NextResponse.json(
              {
                success: false,
                error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa cứng hóa đơn.',
              },
              { status: 403 }
            );
          }
        } else {
          const cancelReason = data.cancel_reason || data['Lý do hủy'] || data['Ghi chú'] || 'Quản lý yêu cầu hủy hóa đơn';
          const cancelledBy = data.cancelled_by || data['Người hủy'] || staff.user_metadata?.name || 'Quản lý';
          const cancelNote = `[ĐÃ HỦY] ${cancelReason} (Bởi: ${cancelledBy} lúc ${new Date().toLocaleString('vi-VN')})`;

          const { error: cancelError } = await supabase
            .from('HOADON')
            .update({
              'Trạng thái': 'Đã hủy',
              'Ghi chú': cancelNote,
            })
            .eq(pk, targetId);

          if (cancelError) {
            console.warn('Supabase HOADON soft delete warning:', cancelError.message);
            return NextResponse.json({ success: false, error: cancelError.message }, { status: 400 });
          }

          return NextResponse.json({
            success: true,
            softDeleted: true,
            message: 'Hóa đơn đã được lưu trữ an toàn dưới dạng Đã hủy để chống thất thoát.',
          });
        }
      }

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
