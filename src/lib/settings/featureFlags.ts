export type SystemFeatureKey =
  | 'module_inventory'
  | 'module_bom_recipe'
  | 'module_crm'
  | 'module_qr_order'
  | 'module_ai_suite'
  | 'module_advanced_reports'
  | 'pos_barcode_scanner'
  | 'pos_topping_modal'
  | 'pos_transfer_table'
  | 'pos_qr_inbox'
  | 'pos_ai_assistant'
  | 'pos_offline_queue'
  | 'pos_kitchen_print'
  | 'pos_customer_Create'
  | 'enableVat'
  | 'enforce_single_device_session';

export type FeatureCategory =
  | 'Phân hệ Mở rộng (Modules)'
  | 'POS & Bán hàng'
  | 'Bếp & QR'
  | 'Hệ thống & AI';

export interface FeatureFlagItem {
  key: SystemFeatureKey;
  name: string;
  description: string;
  category: FeatureCategory;
  enabledGlobally: boolean;
  allowedRoles: string[];
  parentKey?: SystemFeatureKey;
}

export interface StaffFeatureOverrides {
  [username: string]: {
    granted: SystemFeatureKey[];
    revoked: SystemFeatureKey[];
  };
}

export interface SystemFeaturesPayload {
  flags: Record<SystemFeatureKey, boolean>;
  rolePermissions: Record<SystemFeatureKey, string[]>;
  staffOverrides: StaffFeatureOverrides;
  updatedAt?: string;
  updatedBy?: string;
}

export const FEATURE_STORAGE_KEY = 'h2_system_features_config';
export const FEATURE_EVENT_NAME = 'h2:feature-flags-updated';

/**
 * Bản đồ phụ thuộc Cha -> Con:
 * Khi module cha bị tắt, toàn bộ module/tính năng con trực tiếp hoặc gián tiếp tự động bị vô hiệu hóa.
 */
export const FEATURE_PARENT_MAP: Partial<Record<SystemFeatureKey, SystemFeatureKey>> = {
  module_bom_recipe: 'module_inventory',
  pos_customer_Create: 'module_crm',
  pos_qr_inbox: 'module_qr_order',
  pos_ai_assistant: 'module_ai_suite',
};

export const DEFAULT_ALLOWED_ROLES = [
  'Admin',
  'Quản trị viên',
  'Giám đốc',
  'Quản lý',
  'Thu ngân',
  'Nhân viên',
  'Pha chế / Bếp',
];

export const CONFIGURABLE_ROLES = [
  { id: 'Quản lý', label: 'Quản lý / Giám đốc', aliases: ['Quản lý', 'Giám đốc'] },
  { id: 'Thu ngân', label: 'Thu ngân / Nhân viên POS', aliases: ['Thu ngân', 'Nhân viên'] },
  { id: 'Pha chế / Bếp', label: 'Pha chế / Bếp', aliases: ['Pha chế / Bếp', 'Pha chế', 'Bếp'] },
];

export const SYSTEM_FEATURE_DEFINITIONS: FeatureFlagItem[] = [
  // === Nhóm Phân hệ Mở rộng (Modules) ===
  {
    key: 'module_inventory',
    name: 'Phân hệ Quản lý Kho & Nguyên liệu',
    description:
      'Bật/tắt toàn bộ chức năng danh mục nguyên liệu, nhập/xuất kho, kiểm kê, nhà cung cấp và dự báo tồn kho. Khi tắt sẽ tự động tắt luôn Định mức BOM & trừ kho.',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'module_bom_recipe',
    name: 'Định mức Công thức BOM & Trừ kho tự động',
    description:
      'Liên kết từng món bán ra với định lượng nguyên liệu (CAUHINH) để tự động khấu trừ/hoàn kho nguyên vật liệu khi thanh toán hoặc hủy hóa đơn.',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
    parentKey: 'module_inventory',
  },
  {
    key: 'module_crm',
    name: 'Phân hệ Khách hàng thành viên & Công nợ (CRM)',
    description:
      'Quản lý hồ sơ khách hàng thân thiết, tích điểm, ưu đãi theo hạng thẻ, sổ công nợ và báo cáo khách hàng. Khi tắt, POS sẽ bán nhanh ở chế độ Khách lẻ (không ghi nợ).',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'module_qr_order',
    name: 'Phân hệ Khách tự quét QR gọi món tại bàn',
    description:
      'Cho phép khách hàng quét mã QR tại bàn (/order) để tự chọn món và gửi đơn về quầy POS. Khi tắt sẽ khóa trang đặt món QR và ẩn hộp thư đơn QR.',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'module_ai_suite',
    name: 'Hệ sinh thái Trợ lý ảo AI & Quét Menu OCR',
    description:
      'Bao gồm Trợ lý AI toàn cục, Chatbot tư vấn khách hàng, AI gọi món tại POS, quản trị tri thức RAG và công cụ AI OCR tạo món từ ảnh chụp menu.',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'module_advanced_reports',
    name: 'Hệ thống Báo cáo Phân tích Mở rộng (BI)',
    description:
      'Hiển thị đầy đủ bộ báo cáo chuyên sâu (Dashboard BI, Món bán chạy, Lợi nhuận sản phẩm, Hiệu suất nhân viên, Tổng hợp). Khi tắt chỉ giữ lại Báo cáo bán hàng cốt lõi (/reports/sales).',
    category: 'Phân hệ Mở rộng (Modules)',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },

  // === Nhóm POS & Bán hàng ===
  {
    key: 'pos_barcode_scanner',
    name: 'Máy quét mã vạch (Barcode Scanner)',
    description:
      'Hiển thị công cụ quét mã vạch sản phẩm trên màn hình POS. Mặc định tắt để giao diện quán trà sữa gọn gàng, Admin có thể bật khi cần dùng hoặc demo.',
    category: 'POS & Bán hàng',
    enabledGlobally: false,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'pos_topping_modal',
    name: 'Popup chọn Topping & Đường/Đá khi bấm món',
    description:
      'Mở bảng tùy chọn Size (M/L), mức Đường, mức Đá và Topping đi kèm ngay khi nhấp chọn món trên màn hình POS.',
    category: 'POS & Bán hàng',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'pos_transfer_table',
    name: 'Chức năng Chuyển bàn',
    description:
      'Cho phép nhân viên chuyển toàn bộ đơn hàng và món đang phục vụ từ bàn này sang bàn khác trên màn hình POS.',
    category: 'POS & Bán hàng',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'pos_customer_Create',
    name: 'Tạo & Gắn khách hàng thành viên tại POS',
    description:
      'Cho phép tìm kiếm, thêm mới khách hàng thành viên để tích điểm và quản lý công nợ ngay tại quầy thu ngân (phụ thuộc Phân hệ CRM).',
    category: 'POS & Bán hàng',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
    parentKey: 'module_crm',
  },
  {
    key: 'enableVat',
    name: 'Thuế VAT mặc định (10%)',
    description:
      'Áp dụng thuế giá trị gia tăng (VAT 10%) mặc định trên hóa đơn POS và đơn QR. Mặc định tắt (0%) để phù hợp vận hành thực tế tại quán.',
    category: 'POS & Bán hàng',
    enabledGlobally: false,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },

  // === Nhóm Bếp & QR ===
  {
    key: 'pos_qr_inbox',
    name: 'Tiếp nhận đơn QR tại bàn',
    description:
      'Hiển thị hộp thư nhận đơn tự động khi khách hàng quét mã QR gọi món tại bàn trên màn hình POS (phụ thuộc Phân hệ QR).',
    category: 'Bếp & QR',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
    parentKey: 'module_qr_order',
  },
  {
    key: 'pos_kitchen_print',
    name: 'Gửi bếp & In tem nhãn pha chế',
    description:
      'Cho phép đồng bộ đơn hàng xuống màn hình KDS Bếp/Pha chế và in tem nhãn dán ly tự động.',
    category: 'Bếp & QR',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },

  // === Nhóm Hệ thống & AI ===
  {
    key: 'pos_ai_assistant',
    name: 'Trợ lý ảo AI nội bộ tại POS',
    description:
      'Hiển thị nút Trợ lý AI thông minh hỗ trợ gọi món bằng giọng nói, tra cứu công thức và điều khiển POS nhanh (phụ thuộc Hệ sinh thái AI).',
    category: 'Hệ thống & AI',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
    parentKey: 'module_ai_suite',
  },
  {
    key: 'pos_offline_queue',
    name: 'Chế độ Bán hàng Ngoại tuyến (Offline Resilience)',
    description:
      'Tự động lưu đơn hàng vào hàng đợi cục bộ khi mất kết nối mạng và đồng bộ lại lên máy chủ khi có mạng.',
    category: 'Hệ thống & AI',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
  {
    key: 'enforce_single_device_session',
    name: 'Giới hạn đăng nhập 1 thiết bị (Tự động đăng xuất máy khác)',
    description:
      'Khi bật, nếu một tài khoản đăng nhập trên thiết bị mới, hệ thống sẽ tự động đăng xuất tài khoản đó khỏi các thiết bị cũ. Khi tắt, cho phép đăng nhập cùng lúc trên nhiều thiết bị.',
    category: 'Hệ thống & AI',
    enabledGlobally: true,
    allowedRoles: [...DEFAULT_ALLOWED_ROLES],
  },
];

/**
 * Lấy danh sách tất cả các tính năng con (trực tiếp + gián tiếp) của 1 công tắc cha.
 */
export function getChildFeatureKeys(parentKey: SystemFeatureKey): SystemFeatureKey[] {
  const result: SystemFeatureKey[] = [];
  for (const [child, parent] of Object.entries(FEATURE_PARENT_MAP) as Array<
    [SystemFeatureKey, SystemFeatureKey]
  >) {
    if (parent === parentKey) {
      result.push(child, ...getChildFeatureKeys(child));
    }
  }
  return result;
}

/**
 * Áp dụng quy tắc kéo theo (cascade): nếu module cha bị tắt thì mọi cờ con cũng bị tắt.
 */
export function applyFeatureFlagCascade(
  flags: Record<SystemFeatureKey, boolean>
): Record<SystemFeatureKey, boolean> {
  const next = { ...flags };
  // Lặp 2 vòng để đảm bảo lan truyền nhiều tầng nếu có
  for (let pass = 0; pass < 2; pass++) {
    for (const [childKey, parentKey] of Object.entries(FEATURE_PARENT_MAP) as Array<
      [SystemFeatureKey, SystemFeatureKey]
    >) {
      if (parentKey && next[parentKey] === false) {
        next[childKey] = false;
      }
    }
  }
  return next;
}

export function createDefaultFeatureConfig(): SystemFeaturesPayload {
  const flags = {} as Record<SystemFeatureKey, boolean>;
  const rolePermissions = {} as Record<SystemFeatureKey, string[]>;

  for (const item of SYSTEM_FEATURE_DEFINITIONS) {
    flags[item.key] = item.enabledGlobally;
    rolePermissions[item.key] = [...item.allowedRoles];
  }

  return {
    flags: applyFeatureFlagCascade(flags),
    rolePermissions,
    staffOverrides: {},
  };
}

/**
 * Cấu hình Preset: "Chế độ Đồ án Tinh gọn (Core POS)"
 * Tắt 6 phân hệ mở rộng để tập trung luồng cốt lõi: Bàn -> Thực đơn -> Bán hàng POS -> Bếp KDS -> Hóa đơn -> Báo cáo doanh thu.
 */
export function createCorePosPresetConfig(
  prev?: Partial<SystemFeaturesPayload>
): SystemFeaturesPayload {
  const base = prev ? normalizeFeatureConfig(prev) : createDefaultFeatureConfig();
  base.flags = applyFeatureFlagCascade({
    ...base.flags,
    module_inventory: false,
    module_bom_recipe: false,
    module_crm: false,
    module_qr_order: false,
    module_ai_suite: false,
    module_advanced_reports: false,
    pos_topping_modal: true,
    pos_transfer_table: true,
    pos_kitchen_print: true,
    pos_offline_queue: true,
    enforce_single_device_session: true,
    pos_barcode_scanner: false,
    enableVat: false,
  });
  return base;
}

/**
 * Cấu hình Preset: "Chuẩn Bảo vệ Đồ án" (Bật đầy đủ POS, Kho, BOM, CRM, QR, KDS, AI, BI; tắt Barcode & VAT).
 */
export function createThesisSafePresetConfig(
  prev?: Partial<SystemFeaturesPayload>
): SystemFeaturesPayload {
  const base = prev ? normalizeFeatureConfig(prev) : createDefaultFeatureConfig();
  base.flags = applyFeatureFlagCascade({
    ...base.flags,
    module_inventory: true,
    module_bom_recipe: true,
    module_crm: true,
    module_qr_order: true,
    module_ai_suite: true,
    module_advanced_reports: true,
    pos_topping_modal: true,
    pos_transfer_table: true,
    pos_customer_Create: true,
    pos_qr_inbox: true,
    pos_kitchen_print: true,
    pos_ai_assistant: true,
    pos_offline_queue: true,
    enforce_single_device_session: true,
    pos_barcode_scanner: false,
    enableVat: false,
  });
  return base;
}

export const DEFAULT_FEATURE_CONFIG: SystemFeaturesPayload = createDefaultFeatureConfig();

export function normalizeFeatureConfig(
  raw?: Partial<SystemFeaturesPayload> | null
): SystemFeaturesPayload {
  const base = createDefaultFeatureConfig();
  if (!raw || typeof raw !== 'object') return base;

  if (raw.flags && typeof raw.flags === 'object') {
    for (const item of SYSTEM_FEATURE_DEFINITIONS) {
      if (typeof raw.flags[item.key] === 'boolean') {
        base.flags[item.key] = raw.flags[item.key];
      }
    }
    // Hỗ trợ alias defaultVatEnabled / enable_vat nếu có cấu hình cũ
    const rawFlagsAny = raw.flags as Record<string, unknown>;
    if (typeof rawFlagsAny.enableVat !== 'boolean') {
      if (typeof rawFlagsAny.defaultVatEnabled === 'boolean') {
        base.flags.enableVat = rawFlagsAny.defaultVatEnabled;
      } else if (typeof rawFlagsAny.enable_vat === 'boolean') {
        base.flags.enableVat = rawFlagsAny.enable_vat;
      }
    }
    base.flags = applyFeatureFlagCascade(base.flags);
  }

  if (raw.rolePermissions && typeof raw.rolePermissions === 'object') {
    for (const item of SYSTEM_FEATURE_DEFINITIONS) {
      const roles = raw.rolePermissions[item.key];
      if (Array.isArray(roles)) {
        base.rolePermissions[item.key] = roles.map((r) => String(r));
      }
    }
  }

  if (raw.staffOverrides && typeof raw.staffOverrides === 'object') {
    const cleanOverrides: StaffFeatureOverrides = {};
    for (const [username, entry] of Object.entries(raw.staffOverrides)) {
      if (entry && typeof entry === 'object') {
        cleanOverrides[username.toLowerCase().trim()] = {
          granted: Array.isArray(entry.granted) ? entry.granted : [],
          revoked: Array.isArray(entry.revoked) ? entry.revoked : [],
        };
      }
    }
    base.staffOverrides = cleanOverrides;
  }

  if (raw.updatedAt) base.updatedAt = raw.updatedAt;
  if (raw.updatedBy) base.updatedBy = raw.updatedBy;

  return base;
}

/**
 * Kiểm tra trạng thái công tắc tổng (dùng cho API Server-Side và trang công khai như /order).
 * Tự động áp dụng ràng buộc cha-con và tương thích ngược với cấu hình DB cũ chưa có key mới.
 */
export function isGlobalFeatureEnabled(
  featureKey: SystemFeatureKey,
  rawConfig?: Partial<SystemFeaturesPayload> | null
): boolean {
  const normalized = normalizeFeatureConfig(rawConfig);
  const parentKey = FEATURE_PARENT_MAP[featureKey];
  if (parentKey && normalized.flags[parentKey] === false) {
    return false;
  }
  return normalized.flags[featureKey] !== false;
}

export function getStoredFeatureConfig(): SystemFeaturesPayload {
  if (typeof window === 'undefined') return DEFAULT_FEATURE_CONFIG;
  try {
    const raw = localStorage.getItem(FEATURE_STORAGE_KEY);
    if (!raw) return DEFAULT_FEATURE_CONFIG;
    return normalizeFeatureConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_FEATURE_CONFIG;
  }
}

export function saveStoredFeatureConfig(config: SystemFeaturesPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeFeatureConfig(config);
    localStorage.setItem(FEATURE_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(FEATURE_EVENT_NAME, { detail: normalized }));
  } catch {
    // Bỏ qua lỗi ghi localStorage
  }
}

/**
 * Kiểm tra quyền sử dụng tính năng hệ thống của người dùng hiện tại:
 * 0. Nếu tính năng có module cha và module cha bị vô hiệu hóa với user này -> Trả về `false`.
 * 1. Nếu công tắc tổng `flags[featureKey] === false` -> Trả về `false` cho tất cả tài khoản.
 * 2. Nếu công tắc tổng `flags[featureKey] === true`:
 *    - Nếu tài khoản là Admin / Quản trị viên -> Luôn trả về `true`.
 *    - Kiểm tra `staffOverrides[username]` (revoked / granted).
 *    - Kiểm tra `rolePermissions[featureKey]` có chứa vai trò của nhân viên không.
 */
export function isFeatureEnabledForUser(
  featureKey: SystemFeatureKey,
  userData: Record<string, unknown> | null | undefined,
  config?: SystemFeaturesPayload
): boolean {
  const activeConfig = config ? normalizeFeatureConfig(config) : getStoredFeatureConfig();

  // 0. Ràng buộc cha - con: module cha bị tắt (toàn cục hoặc theo vai trò/nhân viên) -> con tự động tắt
  const parentKey = FEATURE_PARENT_MAP[featureKey];
  if (parentKey && !isFeatureEnabledForUser(parentKey, userData, activeConfig)) {
    return false;
  }

  // 1. Nếu công tắc tổng bị tắt bởi Admin -> Vô hiệu hóa và ẩn cho toàn bộ tài khoản
  if (activeConfig.flags[featureKey] === false) {
    return false;
  }

  // Nếu chưa có thông tin user (đang khởi tạo client), trả về trạng thái công tắc tổng
  if (!userData) {
    return Boolean(activeConfig.flags[featureKey]);
  }

  const username = String(userData.username || userData.IDNV || '')
    .toLowerCase()
    .trim();
  const rawRole = String(
    userData['Phân quyền'] || userData['Vai trò'] || userData.role || 'Nhân viên'
  ).trim();
  const roleLower = rawRole.toLowerCase();

  // 2. Tài khoản Admin / Quản trị viên luôn có quyền khi công tắc tổng đang bật
  if (
    roleLower === 'admin' ||
    roleLower === 'quản trị viên' ||
    username === 'admin'
  ) {
    return true;
  }

  // 3. Kiểm tra phân quyền đặc cách theo từng nhân viên (Staff Feature Overrides)
  if (username && activeConfig.staffOverrides[username]) {
    const userOverride = activeConfig.staffOverrides[username];
    if (Array.isArray(userOverride.revoked) && userOverride.revoked.includes(featureKey)) {
      return false;
    }
    if (Array.isArray(userOverride.granted) && userOverride.granted.includes(featureKey)) {
      return true;
    }
  }

  // 4. Kiểm tra quyền theo vai trò mặc định (Role Permissions)
  const allowedRoles = activeConfig.rolePermissions[featureKey] || DEFAULT_ALLOWED_ROLES;
  const matchedGroup = CONFIGURABLE_ROLES.find((g) =>
    g.aliases.some((alias) => alias.toLowerCase() === roleLower)
  );

  if (matchedGroup) {
    return allowedRoles.some(
      (r) =>
        r.toLowerCase() === matchedGroup.id.toLowerCase() ||
        matchedGroup.aliases.some((a) => a.toLowerCase() === r.toLowerCase())
    );
  }

  return allowedRoles.some((r) => r.toLowerCase() === roleLower);
}
