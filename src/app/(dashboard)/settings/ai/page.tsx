'use client';

import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Clock, Loader2, Lock, Mic, Shield, ShieldAlert, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import authUtils from '@/utils/authUtils';
import { FAQManager } from './components/FAQManager';
import { RecipeNotesManager } from './components/RecipeNotesManager';
import { AIAuditLogViewer } from './components/AIAuditLogViewer';
import { RAGKnowledgeManager } from './components/RAGKnowledgeManager';
import { SupportFeedbackInbox } from './components/SupportFeedbackInbox';
import {
  AI_AGENT_PERMISSION_METADATA,
  AI_SETTINGS_UPDATED_EVENT,
  DEFAULT_AI_AGENT_PERMISSIONS,
  normalizeAiAgentPermissions,
  type AIAgentPermissions,
} from '@/lib/ai/permissions';

interface AISettingsConfig {
  enabled: boolean;
  autoSubmitVoice: boolean;
  voiceSilenceTimeoutMs: number;
  maxItemQuantity: number;
  agentPermissions: AIAgentPermissions;
}

export default function AISettingsPage() {
  const [settings, setSettings] = useState<AISettingsConfig>({
    enabled: true,
    autoSubmitVoice: true,
    voiceSilenceTimeoutMs: 1500,
    maxItemQuantity: 10,
    agentPermissions: { ...DEFAULT_AI_AGENT_PERMISSIONS },
  });
  const [isAdmin, setIsAdmin] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const localUser = authUtils.getUserData();
      if (localUser) {
        const localRole = localUser['Phân quyền'] || '';
        const isLocalAdmin = localRole === 'Admin' || localUser.username?.toLowerCase() === 'admin';
        setIsAdmin(isLocalAdmin);
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage nếu có
    }

    fetch('/api/ai/settings')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || 'Không tải được cài đặt.');
        if (typeof result.isAdmin === 'boolean') setIsAdmin(result.isAdmin);
        if (result.settings) {
          setSettings({
            ...result.settings,
            agentPermissions: normalizeAiAgentPermissions(result.settings.agentPermissions),
          });
        } else if (typeof result.enabled === 'boolean') {
          setSettings((prev) => ({ ...prev, enabled: result.enabled }));
        }
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Không tải được cài đặt.'))
      .finally(() => setLoading(false));
  }, []);

  async function saveSettings(nextSettings: AISettingsConfig) {
    setSaving(true);
    setError('');
    setSavedSuccess(false);
    try {
      const response = await fetch('/api/ai/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextSettings),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Không lưu được cài đặt.');
      if (typeof result.isAdmin === 'boolean') setIsAdmin(result.isAdmin);
      const nextSaved: AISettingsConfig = {
        ...result.settings,
        agentPermissions: normalizeAiAgentPermissions(result.settings?.agentPermissions),
      };
      setSettings(nextSaved);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AI_SETTINGS_UPDATED_EVENT, { detail: nextSaved }));
      }
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không lưu được cài đặt.');
    } finally {
      setSaving(false);
    }
  }

  function handleToggleEnabled(enabled: boolean) {
    const updated = { ...settings, enabled };
    setSettings(updated);
    saveSettings(updated);
  }

  function handleToggleAutoSubmit(autoSubmitVoice: boolean) {
    const updated = { ...settings, autoSubmitVoice };
    setSettings(updated);
  }

  function handleChangeSilenceTimeout(value: string) {
    const updated = { ...settings, voiceSilenceTimeoutMs: Number(value) };
    setSettings(updated);
  }

  function handleChangeMaxQuantity(value: string) {
    const num = parseInt(value, 10);
    if (!isNaN(num) && num > 0) {
      const updated = { ...settings, maxItemQuantity: num };
      setSettings(updated);
    }
  }

  function handleToggleAgentPermission(key: keyof AIAgentPermissions, checked: boolean) {
    const updated: AISettingsConfig = {
      ...settings,
      agentPermissions: {
        ...settings.agentPermissions,
        [key]: checked,
      },
    };
    setSettings(updated);
    void saveSettings(updated);
  }

  function handleLockAllAgentPermissions() {
    const updated: AISettingsConfig = {
      ...settings,
      agentPermissions: { ...DEFAULT_AI_AGENT_PERMISSIONS },
    };
    setSettings(updated);
    void saveSettings(updated);
  }

  const enabledPermissionCount = Object.values(settings.agentPermissions).filter(Boolean).length;

  return (
    <div className="max-w-4xl space-y-6 pb-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Bot className="h-7 w-7 text-indigo-600" /> Trung tâm Cài đặt Trợ lý AI POS
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Quản lý tính năng, giọng nói, giới hạn an toàn, sổ tay công thức/dị ứng và nhật ký kiểm toán AI.
          </p>
        </div>
        {savedSuccess && (
          <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 py-1.5 px-3 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-green-600" /> Đã lưu cài đặt thành công
          </Badge>
        )}
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-200">{error}</p>}

      {!isAdmin && !loading && (
        <div className="p-3 rounded-lg bg-amber-50 text-amber-800 text-sm border border-amber-200 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
          <span>Tài khoản hiện tại có quyền <strong>Nhân viên</strong> (chỉ xem). Để thay đổi cài đặt Chatbot, vui lòng đăng nhập tài khoản <strong>Admin</strong>.</span>
        </div>
      )}

      {/* 1. Công tắc chính */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Trạng thái hoạt động toàn hệ thống</CardTitle>
              <CardDescription>Bật/tắt popup Trợ lý AI trên toàn bộ màn hình POS.</CardDescription>
            </div>
            {loading || saving ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : (
              <Switch checked={settings.enabled} onCheckedChange={handleToggleEnabled} disabled={!isAdmin} />
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${settings.enabled ? 'bg-green-500' : 'bg-gray-400'}`} />
            {settings.enabled ? 'Trợ lý AI đang hoạt động bình thường' : 'Trợ lý AI đang tắt toàn bộ'}
          </div>
        </CardContent>
      </Card>

      {/* 2. Cài đặt Giọng nói & Nhận diện */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Mic className="h-5 w-5 text-indigo-600" /> Tương tác Giọng nói & Dứt câu
          </CardTitle>
          <CardDescription>Tùy chỉnh hành vi thu âm và tự động gửi lệnh khi nói xong.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between py-2 border-b">
            <div>
              <p className="font-medium text-sm">Tự động gửi sau khi dứt câu (Auto-submit on silence)</p>
              <p className="text-xs text-muted-foreground">Không cần bấm nút gửi; AI sẽ tự động phân tích ngay khi bạn dừng nói.</p>
            </div>
            <Switch
              checked={settings.autoSubmitVoice}
              onCheckedChange={handleToggleAutoSubmit}
              disabled={!isAdmin || !settings.enabled}
            />
          </div>

          <div className="flex items-center justify-between py-2 border-b">
            <div>
              <p className="font-medium text-sm flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-muted-foreground" /> Thời gian chờ dứt câu
              </p>
              <p className="text-xs text-muted-foreground">Độ trễ tính từ lúc ngưng nói đến khi AI bắt đầu xử lý.</p>
            </div>
            <div className="w-48">
              <Select
                value={String(settings.voiceSilenceTimeoutMs)}
                onValueChange={handleChangeSilenceTimeout}
                disabled={!isAdmin || !settings.enabled || !settings.autoSubmitVoice}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Chọn thời gian" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1000">1.0 giây (Siêu nhanh)</SelectItem>
                  <SelectItem value="1500">1.5 giây (Tiêu chuẩn)</SelectItem>
                  <SelectItem value="2000">2.0 giây (Thư thả)</SelectItem>
                  <SelectItem value="2500">2.5 giây</SelectItem>
                  <SelectItem value="3000">3.0 giây (Chậm rãi)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Giới hạn an toàn (Safety Limits) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldAlert className="h-5 w-5 text-amber-600" /> Giới hạn an toàn gọi món
          </CardTitle>
          <CardDescription>Ngăn ngừa việc gọi nhầm số lượng quá lớn bằng giọng nói hoặc phím tắt.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between py-2">
            <div>
              <p className="font-medium text-sm">Số lượng món tối đa cho mỗi lệnh</p>
              <p className="text-xs text-muted-foreground">Nếu khách gọi vượt quá số ly này, AI sẽ yêu cầu quản lý xác nhận riêng.</p>
            </div>
            <div className="w-28">
              <Input
                type="number"
                min="1"
                max="50"
                value={settings.maxItemQuantity}
                onChange={(e) => handleChangeMaxQuantity(e.target.value)}
                disabled={!isAdmin || !settings.enabled}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3.5. Quyền thao tác nâng cao của AI Agent (Cần gạt thích nghi) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Shield className="h-5 w-5 text-indigo-600" /> Quyền thao tác nâng cao của AI Agent
              </CardTitle>
              <CardDescription className="mt-1">
                Các quyền nhạy cảm mặc định <strong>tắt (cấm)</strong> để bảo vệ vận hành thực tế của quán. Admin có thể bật từng cần gạt để AI thích nghi hoặc thử nghiệm thêm.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 font-semibold">
                Đang bật {enabledPermissionCount}/{AI_AGENT_PERMISSION_METADATA.length} quyền
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLockAllAgentPermissions}
                disabled={!isAdmin || loading || saving || enabledPermissionCount === 0}
                className="h-8 text-xs border-slate-300"
              >
                <Lock className="h-3.5 w-3.5 mr-1.5" />
                Khóa tất cả
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 leading-relaxed">
            <strong>Hàng rào bảo vệ cứng luôn bật:</strong> Dù bật quyền nào bên dưới, AI vẫn <strong>không bao giờ</strong> được phép sửa giá món về 0đ, xóa cơ sở dữ liệu/hóa đơn, cấp quyền Admin hay bị tấn công Prompt Injection. Mọi thao tác nhạy cảm khi bật vẫn đi qua thẻ xác nhận bấm tay.
          </div>

          <div className="divide-y rounded-lg border">
            {AI_AGENT_PERMISSION_METADATA.map((perm) => {
              const checked = Boolean(settings.agentPermissions[perm.key]);
              const badgeClass =
                perm.riskTone === 'danger'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : perm.riskTone === 'warning'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-sky-50 text-sky-700 border-sky-200';
              return (
                <div
                  key={perm.key}
                  className="flex items-start justify-between gap-4 p-3.5 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm text-slate-900">{perm.title}</p>
                      <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${badgeClass}`}>
                        {perm.riskLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug">{perm.description}</p>
                    <p className="text-[11px] text-indigo-700 font-medium">
                      Ví dụ thử: <span className="font-mono bg-indigo-50 px-1.5 py-0.5 rounded">&ldquo;{perm.exampleCommand}&rdquo;</span>
                    </p>
                  </div>
                  <div className="pt-1 shrink-0">
                    <Switch
                      checked={checked}
                      onCheckedChange={(val) => handleToggleAgentPermission(perm.key, val)}
                      disabled={!isAdmin || !settings.enabled || loading || saving}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Nút lưu cài đặt */}
      <div className="flex justify-end">
        <Button
          onClick={() => saveSettings(settings)}
          disabled={!isAdmin || loading || saving}
          className="bg-indigo-600 hover:bg-indigo-700 text-white min-w-[140px]"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          Lưu cài đặt
        </Button>
      </div>

      {/* 4. Kho Tri Thức RAG Nội Bộ Dự Án (Anti-Hallucination & Simulator) */}
      <RAGKnowledgeManager isAdmin={isAdmin} />

      {/* 5. Quản lý FAQ tùy biến */}
      <FAQManager isAdmin={isAdmin} />

      {/* 6. Sổ tay Công thức, Thành phần & Cảnh báo Dị ứng (P2) */}
      <RecipeNotesManager isAdmin={isAdmin} />

      {/* 7. Nhật ký Kiểm toán AI (AI Audit Log & Độ chuẩn xác) */}
      <AIAuditLogViewer />

      {/* 8. Hộp thư Phản hồi & Lỗi người dùng (Tier-2 Support Escalation) */}
      <SupportFeedbackInbox isAdmin={isAdmin} />

      {/* 7. Tổng hợp Khả năng đã kích hoạt (P0, P1 & P2) */}
      <div className="grid md:grid-cols-2 gap-6 pt-2">
        <Card className="border-indigo-100 bg-indigo-50/40">
          <CardHeader>
            <CardTitle className="text-indigo-900 text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" /> Khả năng đã kích hoạt (P0 & P1)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-indigo-950">
            <p>✓ <strong>Gọi món tiếng Việt</strong>: Hiểu viết tắt (ts, dcs, bx...), gõ không dấu, chuẩn hóa theo menu.</p>
            <p>✓ <strong>Tự động nhận diện bàn</strong>: Lệnh &ldquo;bàn 3&rdquo;, &ldquo;b3&rdquo;, &ldquo;mang về&rdquo; tự động mở đúng bàn trên POS.</p>
            <p>✓ <strong>Hỏi đáp nghiệp vụ POS</strong>: Hướng dẫn sử dụng POS, phím tắt F1-F5, kết nối máy in nhiệt K80/K57.</p>
            <p>✓ <strong>FAQ quán tùy biến (P1)</strong>: Quản lý câu hỏi tiện ích (Wifi, giờ mở cửa, gửi xe, ưu đãi) cho POS & Quét mã bàn.</p>
            <p>✓ <strong>Phân quyền Context-aware</strong>: Tự động từ chối nếu tài khoản không đủ quyền quản trị.</p>
          </CardContent>
        </Card>

        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <CardTitle className="text-emerald-900 text-base flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" /> ✨ Khả năng nâng cao đã kích hoạt (P1 & P2)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-emerald-950">
            <p>✓ <strong>Tùy chọn chi tiết Size/Đường/Đá/Topping</strong>: Bóc tách chuẩn Size M/L, % đường, % đá và danh sách topping đi kèm.</p>
            <p>✓ <strong>Cart Action nâng cao & Diff trực quan</strong>: Chặn bớt món âm giỏ, hỏi rõ món trùng loại, bảng so sánh trước/sau trực quan.</p>
            <p>✓ <strong>Sổ tay công thức & Dị ứng</strong>: Tra cứu định lượng pha chế Barista, cảnh báo Lactose/Gluten, mức Caffeine & Calo.</p>
            <p>✓ <strong>AI Audit Log</strong>: Nhật ký kiểm toán câu lệnh AI, đo độ trễ Rule 0ms vs Gemini LLM và tỷ lệ chuẩn xác.</p>
            <p>✓ <strong>Lưu & quản lý phiên lịch sử chat + Đồng bộ cỡ chữ Chatbot</strong>: Lưu nhiều cuộc trò chuyện và tùy chỉnh cỡ chữ linh hoạt.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
