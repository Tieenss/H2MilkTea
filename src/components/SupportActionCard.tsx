'use client';

import React, { useState } from 'react';
import {
  Wrench,
  Send,
  CheckCircle2,
  AlertTriangle,
  ThumbsUp,
  ThumbsDown,
  HelpCircle,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  TIER1_INTENTS,
  TIER1_REMEDIATION_META,
  executeTier1Remediation,
  recordSupportTelemetry,
  type ClientDiagnosticsSnapshot,
  type SupportClassificationResult,
  type Tier1Intent,
} from '@/lib/ai/supportDiagnostics';
import { redactSensitiveText } from '@/lib/ai/runtimeErrorBuffer';

export interface SupportCardPayload {
  mode: 'tier1_card' | 'tier1_unmet' | 'clarify' | 'tier2_confirm' | 'quick_picker';
  intent?: Tier1Intent;
  choices?: Tier1Intent[];
  reason?: string;
  originalUserMessage: string;
  classification: SupportClassificationResult;
  diagnostics: ClientDiagnosticsSnapshot;
  recentChatContext: Array<{ role: 'user' | 'assistant'; content: string }>;
}

interface SupportActionCardProps {
  payload: SupportCardPayload;
  onNavigate: (path: string) => void;
  onActionCompleted?: (summary: string) => void;
}

export function SupportActionCard({
  payload,
  onNavigate,
  onActionCompleted,
}: SupportActionCardProps) {
  const [activeMode, setActiveMode] = useState(payload.mode);
  const [selectedIntent, setSelectedIntent] = useState<Tier1Intent | undefined>(payload.intent);
  const [isRunning, setIsRunning] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [feedbackGiven, setFeedbackGiven] = useState<'up' | 'down' | null>(null);

  // Tier-2 submission state
  const [tier2Title, setTier2Title] = useState(
    redactSensitiveText(
      payload.classification.summary || payload.originalUserMessage || 'Báo lỗi hệ thống',
      120
    )
  );
  const [tier2Description, setTier2Description] = useState(
    redactSensitiveText(payload.originalUserMessage || '', 600)
  );
  const [tier2Status, setTier2Status] = useState<'idle' | 'submitting' | 'sent' | 'cancelled' | 'error'>('idle');
  const [ticketCode, setTicketCode] = useState<string | null>(null);
  const [tier2Error, setTier2Error] = useState<string | null>(null);

  const handleFeedback = (vote: 'up' | 'down') => {
    if (feedbackGiven) return;
    setFeedbackGiven(vote);
    recordSupportTelemetry({
      timestamp: new Date().toISOString(),
      intent: selectedIntent || payload.classification.intent,
      confidence: payload.classification.confidence,
      source: payload.classification.source,
      usedFallback: payload.classification.usedFallback,
      statusCode: payload.classification.statusCode,
      latencyMs: payload.classification.latencyMs,
      feedback: vote,
    });
  };

  const handleWrongIntent = () => {
    recordSupportTelemetry({
      timestamp: new Date().toISOString(),
      intent: selectedIntent || payload.classification.intent,
      confidence: payload.classification.confidence,
      source: payload.classification.source,
      usedFallback: payload.classification.usedFallback,
      statusCode: payload.classification.statusCode,
      latencyMs: payload.classification.latencyMs,
      feedback: 'wrong_intent',
    });
    setResultMsg(null);
    setActiveMode('quick_picker');
  };

  const handleExecuteTier1 = async (intent: Tier1Intent) => {
    if (isRunning) return;
    setIsRunning(true);
    try {
      const res = await executeTier1Remediation(intent, {
        onNavigate,
      });
      setResultMsg(res.message);
      onActionCompleted?.(res.message);
    } catch {
      setResultMsg('Chưa thể tự thực hiện thao tác này. Bạn có thể gửi phiếu báo lỗi cho quản trị viên.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmitTier2 = async () => {
    if (tier2Status === 'submitting') return;
    setTier2Status('submitting');
    setTier2Error(null);
    try {
      const res = await fetch('/api/support/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: payload.diagnostics.recentErrors.length > 0 ? 'runtime_crash' : 'ux_confusion',
          severity: payload.diagnostics.recentErrors.length > 0 ? 'high' : 'medium',
          title: tier2Title.trim() || 'Báo lỗi từ người dùng',
          userMessage: tier2Description.trim() || payload.originalUserMessage,
          route: payload.diagnostics.route,
          userAgent: payload.diagnostics.userAgent,
          recentErrors: payload.diagnostics.recentErrors,
          chatContext: payload.recentChatContext.slice(-5),
          diagnostics: {
            online: payload.diagnostics.online,
            pendingOfflineCount: payload.diagnostics.pendingOfflineCount,
            elderlyMode: payload.diagnostics.elderlyMode,
            printMode: payload.diagnostics.printMode,
            autoFallbackToBrowser: payload.diagnostics.autoFallbackToBrowser,
            businessProfileComplete: payload.diagnostics.businessProfileComplete,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setTier2Status('error');
        setTier2Error(json?.error || `Gửi phiếu thất bại (HTTP ${res.status}).`);
        return;
      }
      setTicketCode(json.ticketCode || '#FB-SENT');
      setTier2Status('sent');
      onActionCompleted?.(`Đã gửi phiếu báo lỗi ${json.ticketCode} thành công.`);
    } catch {
      setTier2Status('error');
      setTier2Error('Không thể kết nối máy chủ để gửi phiếu. Vui lòng kiểm tra mạng và thử lại.');
    }
  };

  const activeMeta = selectedIntent ? TIER1_REMEDIATION_META[selectedIntent] : null;

  return (
    <div className="mt-2.5 w-full max-w-full rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 shadow-sm p-3 text-xs sm:text-sm space-y-2.5">
      {/* Fallback Banner when LLM is busy / unavailable */}
      {payload.classification.usedFallback && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 px-2.5 py-2 text-[12px] text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>Trợ lý AI đang bận, mình dùng chế độ gợi ý nhanh để hỗ trợ bạn ngay.</span>
        </div>
      )}

      {/* MODE 1: Tier-1 Guided Remediation Card */}
      {activeMode === 'tier1_card' && activeMeta && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
            <Wrench className="h-4 w-4 text-amber-600 shrink-0" />
            <span>{activeMeta.title}</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[13px]">
            {activeMeta.description}
          </p>

          {resultMsg ? (
            <div className="flex items-start gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-2.5 text-emerald-800 dark:text-emerald-200 text-[13px]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="button"
                disabled={isRunning}
                onClick={() => void handleExecuteTier1(activeMeta.intent)}
                className="min-h-[44px] flex-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl text-[13px] px-3"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    Đang thực hiện...
                  </>
                ) : (
                  activeMeta.buttonLabel
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isRunning}
                onClick={handleWrongIntent}
                className="min-h-[44px] border-slate-300 text-slate-700 dark:text-slate-200 hover:bg-slate-100 rounded-xl text-[13px] px-3"
              >
                Không đúng ý tôi
              </Button>
            </div>
          )}

          {/* Feedback thumbs + Tier-2 escape hatch */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[12px] text-slate-500">
              <span>Gợi ý này có hữu ích?</span>
              <button
                type="button"
                onClick={() => handleFeedback('up')}
                aria-label="Hữu ích"
                className={`p-1.5 rounded-lg border transition-colors ${
                  feedbackGiven === 'up'
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-700'
                    : 'border-slate-200 hover:bg-slate-100 text-slate-500'
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleFeedback('down')}
                aria-label="Chưa đúng"
                className={`p-1.5 rounded-lg border transition-colors ${
                  feedbackGiven === 'down'
                    ? 'bg-rose-100 border-rose-300 text-rose-700'
                    : 'border-slate-200 hover:bg-slate-100 text-slate-500'
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setActiveMode('tier2_confirm')}
              className="text-[12px] font-semibold text-indigo-600 hover:underline"
            >
              Vẫn bị lỗi? Gửi cho Admin →
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: Tier-1 Precondition Unmet */}
      {activeMode === 'tier1_unmet' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
            <HelpCircle className="h-4 w-4 text-blue-600 shrink-0" />
            <span>Đã kiểm tra trạng thái thực tế</span>
          </div>
          <p className="text-slate-700 dark:text-slate-300 text-[13px] leading-relaxed">
            {payload.reason}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              onClick={() => setActiveMode('tier2_confirm')}
              className="min-h-[44px] flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-[13px]"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              Gửi phiếu báo lỗi cho Admin
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveMode('quick_picker')}
              className="min-h-[44px] rounded-xl text-[13px]"
            >
              Chọn vấn đề khác
            </Button>
          </div>
        </div>
      )}

      {/* MODE 3: Medium Confidence Clarification */}
      {activeMode === 'clarify' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
            <HelpCircle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Bạn đang gặp vấn đề nào dưới đây?</span>
          </div>
          <div className="flex flex-col gap-2">
            {(payload.choices || []).map((intent) => {
              const meta = TIER1_REMEDIATION_META[intent];
              return (
                <button
                  key={intent}
                  type="button"
                  onClick={() => {
                    setSelectedIntent(intent);
                    setActiveMode('tier1_card');
                  }}
                  className="min-h-[44px] w-full text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-amber-400 hover:bg-amber-50 px-3 py-2 text-[13px] font-medium text-slate-800 dark:text-slate-100 transition-colors"
                >
                  • {meta.shortLabel} — <span className="text-slate-500">{meta.buttonLabel}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveMode('tier2_confirm')}
              className="min-h-[44px] w-full text-left rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100 px-3 py-2 text-[13px] font-semibold text-indigo-700 dark:text-indigo-300 transition-colors"
            >
              • Vấn đề khác — Gửi phiếu báo lỗi cho Admin
            </button>
          </div>
        </div>
      )}

      {/* MODE 4: 6-Topic Quick Picker (Fallback / Wrong Intent Recovery) */}
      {activeMode === 'quick_picker' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
            <Wrench className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Chọn nhanh vấn đề bạn đang gặp</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {TIER1_INTENTS.map((intent) => {
              const meta = TIER1_REMEDIATION_META[intent];
              return (
                <button
                  key={intent}
                  type="button"
                  onClick={() => {
                    setSelectedIntent(intent);
                    setResultMsg(null);
                    setActiveMode('tier1_card');
                  }}
                  className="min-h-[44px] text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-amber-400 hover:bg-amber-50 px-3 py-2 text-[12px] font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            onClick={() => setActiveMode('tier2_confirm')}
            className="min-h-[44px] w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-[13px]"
          >
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Không nằm trong danh sách — Gửi phiếu cho Admin
          </Button>
        </div>
      )}

      {/* MODE 5: Tier-2 Transparent Feedback Confirmation Card */}
      {activeMode === 'tier2_confirm' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Xác nhận gửi phiếu báo lỗi cho Quản trị viên</span>
          </div>

          {tier2Status === 'sent' && ticketCode ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-emerald-800 dark:text-emerald-200 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                <span>Đã gửi thành công! Mã phiếu: {ticketCode}</span>
              </div>
              <p className="text-[12px]">
                Quản trị viên sẽ xem thông tin kỹ thuật đính kèm trong mục Cài đặt AI → Phản hồi &amp; Lỗi người dùng.
              </p>
            </div>
          ) : tier2Status === 'cancelled' ? (
            <div className="flex items-center gap-1.5 text-slate-500 text-[13px]">
              <X className="h-4 w-4" />
              <span>Đã hủy gửi phiếu báo lỗi.</span>
            </div>
          ) : (
            <>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-2.5 text-[12px] text-slate-600 dark:text-slate-300 space-y-1">
                <div>
                  <strong>Trang hiện tại:</strong> <code>{payload.diagnostics.route}</code>
                </div>
                <div>
                  <strong>Lỗi kỹ thuật tự thu thập (đã ẩn thông tin nhạy cảm):</strong>{' '}
                  {payload.diagnostics.recentErrors.length} mục
                </div>
                <div>
                  <strong>Đơn chờ ngoại tuyến:</strong> {payload.diagnostics.pendingOfflineCount} đơn
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                  Tiêu đề ngắn
                </label>
                <input
                  type="text"
                  value={tier2Title}
                  onChange={(e) => setTier2Title(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-[13px] text-slate-900 dark:text-slate-100"
                />
                <label className="block text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                  Mô tả chi tiết sự cố
                </label>
                <textarea
                  rows={3}
                  value={tier2Description}
                  onChange={(e) => setTier2Description(e.target.value)}
                  maxLength={600}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-[13px] text-slate-900 dark:text-slate-100"
                />
              </div>

              {tier2Error && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-[12px] text-rose-700">
                  {tier2Error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  disabled={tier2Status === 'submitting'}
                  onClick={() => void handleSubmitTier2()}
                  className="min-h-[44px] flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-[13px]"
                >
                  {tier2Status === 'submitting' ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      Đang gửi phiếu...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5 mr-1.5" />
                      Xác nhận gửi phiếu cho Admin
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={tier2Status === 'submitting'}
                  onClick={() => setTier2Status('cancelled')}
                  className="min-h-[44px] rounded-xl text-[13px]"
                >
                  Hủy
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
