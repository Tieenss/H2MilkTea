export interface AIAgentPermissions {
  allowTransferTable: boolean;
  allowOpenCheckout: boolean;
  allowSendKitchen: boolean;
  allowClearCart: boolean;
  allowPrintDocuments: boolean;
  allowBulkCreateTables: boolean;
}

export const DEFAULT_AI_AGENT_PERMISSIONS: AIAgentPermissions = {
  allowTransferTable: false,
  allowOpenCheckout: false,
  allowSendKitchen: false,
  allowClearCart: false,
  allowPrintDocuments: false,
  allowBulkCreateTables: false,
};

export const AI_SETTINGS_UPDATED_EVENT = 'h2_ai_settings_updated';

export interface AiPermissionMeta {
  key: keyof AIAgentPermissions;
  title: string;
  description: string;
  exampleCommand: string;
  riskLabel: 'Thấp' | 'Trung bình' | 'Nhạy cảm';
  riskTone: 'info' | 'warning' | 'danger';
}

export const AI_AGENT_PERMISSION_METADATA: AiPermissionMeta[] = [
  {
    key: 'allowTransferTable',
    title: 'Chuyển bàn & Gộp bàn',
    description:
      'Cho phép AI nhận diện lệnh chuyển hoặc gộp đơn giữa hai bàn, hiển thị phiếu xác nhận rồi gọi API chuyển bàn POS thật.',
    exampleCommand: 'Chuyển đơn của bàn 2 sang cho bàn 3',
    riskLabel: 'Trung bình',
    riskTone: 'warning',
  },
  {
    key: 'allowOpenCheckout',
    title: 'Mở hộp thoại thanh toán / tính tiền',
    description:
      'Cho phép AI chọn đúng bàn và mở sẵn màn hình thanh toán POS. Thu ngân vẫn phải tự kiểm tra và bấm xác nhận thu tiền.',
    exampleCommand: 'Thanh toán bàn 2',
    riskLabel: 'Nhạy cảm',
    riskTone: 'danger',
  },
  {
    key: 'allowSendKitchen',
    title: 'Gửi đơn sang Màn hình Bếp KDS',
    description:
      'Cho phép AI kích hoạt lệnh gửi toàn bộ món đang chọn ở bàn hiện tại sang màn hình pha chế KDS.',
    exampleCommand: 'Gửi đơn sang bếp pha chế',
    riskLabel: 'Trung bình',
    riskTone: 'warning',
  },
  {
    key: 'allowClearCart',
    title: 'Xóa sạch giỏ hàng POS',
    description:
      'Cho phép AI hiển thị thẻ xác nhận dọn sạch toàn bộ món đang chọn của bàn hiện tại trên màn hình POS.',
    exampleCommand: 'Xóa hết giỏ hàng',
    riskLabel: 'Nhạy cảm',
    riskTone: 'danger',
  },
  {
    key: 'allowPrintDocuments',
    title: 'In tem dán ly & In hóa đơn tạm tính',
    description:
      'Cho phép AI gửi lệnh in tem nhãn dán ly hoặc in hóa đơn tạm tính từ giỏ hàng POS đang mở.',
    exampleCommand: 'In tem dán ly / In hóa đơn thanh toán',
    riskLabel: 'Thấp',
    riskTone: 'info',
  },
  {
    key: 'allowBulkCreateTables',
    title: 'Tạo bàn nhanh hàng loạt',
    description:
      'Cho phép Admin/Quản lý mở nhanh hộp thoại tạo nhiều bàn theo khu vực thông qua câu lệnh chat.',
    exampleCommand: 'Tạo nhanh 5 bàn khu vực Vườn',
    riskLabel: 'Trung bình',
    riskTone: 'warning',
  },
];

/**
 * Chuẩn hóa đối tượng quyền AI Agent an toàn; mọi giá trị thiếu hoặc không hợp lệ đều mặc định `false`.
 */
export function normalizeAiAgentPermissions(raw?: unknown): AIAgentPermissions {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AI_AGENT_PERMISSIONS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    allowTransferTable: obj.allowTransferTable === true,
    allowOpenCheckout: obj.allowOpenCheckout === true,
    allowSendKitchen: obj.allowSendKitchen === true,
    allowClearCart: obj.allowClearCart === true,
    allowPrintDocuments: obj.allowPrintDocuments === true,
    allowBulkCreateTables: obj.allowBulkCreateTables === true,
  };
}
