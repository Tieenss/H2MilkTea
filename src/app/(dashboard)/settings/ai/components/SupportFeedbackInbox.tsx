'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Inbox,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface FeedbackTicket {
  id: string;
  ticket_code: string;
  username: string;
  user_role: string;
  category: string;
  severity: string;
  status: 'open' | 'in_progress' | 'resolved';
  title: string;
  user_message: string;
  route: string;
  user_agent?: string;
  recent_errors?: Array<{ timestamp?: string; source?: string; message?: string }>;
  chat_context?: Array<{ role?: string; content?: string }>;
  diagnostics?: Record<string, unknown>;
  admin_note?: string | null;
  resolved_by?: string | null;
  created_at: string;
  updated_at?: string;
}

interface SupportFeedbackInboxProps {
  isAdmin: boolean;
}

const STATUS_LABELS: Record<'all' | 'open' | 'in_progress' | 'resolved', string> = {
  all: 'Tất cả',
  open: 'Mới tiếp nhận',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
};

export function SupportFeedbackInbox({ isAdmin }: SupportFeedbackInboxProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const fetchTickets = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter === 'all' ? '' : `?status=${encodeURIComponent(statusFilter)}`;
      const res = await fetch(`/api/support/feedback${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error || `Không tải được danh sách phiếu (HTTP ${res.status}).`);
        return;
      }
      const list = Array.isArray(json.data) ? (json.data as FeedbackTicket[]) : [];
      setTickets(list);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        list.forEach((t) => {
          if (next[t.id] === undefined) {
            next[t.id] = t.admin_note || '';
          }
        });
        return next;
      });
    } catch {
      setError('Lỗi kết nối khi tải hộp thư phản hồi.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusFilter]);

  useEffect(() => {
    void fetchTickets();
  }, [fetchTickets]);

  const handleUpdateTicket = async (
    ticket: FeedbackTicket,
    nextStatus: 'open' | 'in_progress' | 'resolved'
  ) => {
    setSavingId(ticket.id);
    setError(null);
    try {
      const res = await fetch('/api/support/feedback', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: ticket.id,
          status: nextStatus,
          adminNote: noteDrafts[ticket.id] ?? ticket.admin_note ?? '',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error || `Cập nhật phiếu thất bại (HTTP ${res.status}).`);
        return;
      }
      await fetchTickets();
    } catch {
      setError('Không thể cập nhật trạng thái phiếu.');
    } finally {
      setSavingId(null);
    }
  };

  if (!isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Inbox className="h-5 w-5 text-indigo-600" />
            Phản hồi &amp; Lỗi người dùng (Tier-2)
          </CardTitle>
          <CardDescription>
            Hộp thư quản trị các phiếu lỗi nâng cao do Trợ lý AI chuyển lên từ nhân viên.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Chỉ tài khoản Quản trị viên (Admin / Quản lý) mới có quyền xem và xử lý hộp thư này.</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Inbox className="h-5 w-5 text-indigo-600" />
              Phản hồi &amp; Lỗi người dùng (Tier-2)
            </CardTitle>
            <CardDescription>
              Tiếp nhận phiếu báo lỗi kỹ thuật kèm log đã ẩn thông tin nhạy cảm từ Trợ lý AI.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void fetchTickets()}
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </Button>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-2 pt-3">
          {(['all', 'open', 'in_progress', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading && tickets.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải danh sách phiếu phản hồi...
          </div>
        ) : tickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-muted-foreground">
            Chưa có phiếu phản hồi nào trong mục này.
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((ticket) => {
              const isExpanded = expandedId === ticket.id;
              const isSaving = savingId === ticket.id;
              return (
                <div
                  key={ticket.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                          {ticket.ticket_code}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            ticket.status === 'resolved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : ticket.status === 'in_progress'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }
                        >
                          {ticket.status === 'resolved' ? (
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                          ) : ticket.status === 'in_progress' ? (
                            <Clock className="h-3 w-3 mr-1" />
                          ) : (
                            <AlertCircle className="h-3 w-3 mr-1" />
                          )}
                          {STATUS_LABELS[ticket.status]}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {ticket.username} ({ticket.user_role}) • <code>{ticket.route}</code>
                        </span>
                      </div>
                      <h4 className="font-semibold text-sm text-slate-900">{ticket.title}</h4>
                      <p className="text-sm text-slate-600 whitespace-pre-wrap">{ticket.user_message}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : ticket.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {isExpanded ? (
                        <>
                          Thu gọn <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Chi tiết &amp; Xử lý <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-3 text-xs">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/80 space-y-1">
                          <div className="font-bold text-slate-700">
                            Lỗi kỹ thuật đính kèm ({ticket.recent_errors?.length || 0})
                          </div>
                          {ticket.recent_errors && ticket.recent_errors.length > 0 ? (
                            <ul className="space-y-1 font-mono text-[11px] text-rose-700 max-h-36 overflow-y-auto">
                              {ticket.recent_errors.map((err, i) => (
                                <li key={i} className="break-all">
                                  [{err.source || 'runtime'}] {err.message}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-slate-500">Không có lỗi runtime ghi nhận.</p>
                          )}
                        </div>

                        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/80 space-y-1">
                          <div className="font-bold text-slate-700">
                            Ngữ cảnh hội thoại gần nhất ({ticket.chat_context?.length || 0})
                          </div>
                          {ticket.chat_context && ticket.chat_context.length > 0 ? (
                            <ul className="space-y-1 text-[11px] text-slate-700 max-h-36 overflow-y-auto">
                              {ticket.chat_context.map((msg, i) => (
                                <li key={i}>
                                  <strong>{msg.role === 'user' ? 'NV' : 'AI'}:</strong> {msg.content}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-slate-500">Không có lịch sử chat đính kèm.</p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block font-semibold text-slate-700">
                          Ghi chú xử lý của Quản trị viên
                        </label>
                        <textarea
                          rows={2}
                          value={noteDrafts[ticket.id] ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                          }
                          placeholder="Nhập hướng khắc phục hoặc ghi chú cho đội kỹ thuật..."
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSaving}
                          onClick={() => void handleUpdateTicket(ticket, 'in_progress')}
                        >
                          Đánh dấu Đang xử lý
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isSaving}
                          onClick={() => void handleUpdateTicket(ticket, 'resolved')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {isSaving ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          )}
                          Đánh dấu Đã giải quyết
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
