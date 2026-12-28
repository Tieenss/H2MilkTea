'use client';

import React from 'react';
import {
  Bot,
  Clock,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatSessionRecord } from './types';

interface AssistantChatHeaderProps {
  isMobile: boolean;
  pageName: string;
  showHistoryPanel: boolean;
  sessions: ChatSessionRecord[];
  currentSessionId: string | null;
  hasCustomWindowPosition: boolean;
  isMaximized: boolean;
  onWindowDragStart: (clientX: number, clientY: number) => void;
  onStartNewChat: () => void;
  onToggleHistoryPanel: () => void;
  onCloseHistoryPanel: () => void;
  onSelectSession: (sess: ChatSessionRecord) => void;
  onDeleteSession: (e: React.MouseEvent, sessionId: string) => void;
  onClearCurrentChat: () => void;
  onResetWindowPosition: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function AssistantChatHeader({
  isMobile,
  pageName,
  showHistoryPanel,
  sessions,
  currentSessionId,
  hasCustomWindowPosition,
  isMaximized,
  onWindowDragStart,
  onStartNewChat,
  onToggleHistoryPanel,
  onCloseHistoryPanel,
  onSelectSession,
  onDeleteSession,
  onClearCurrentChat,
  onResetWindowPosition,
  onToggleMaximize,
  onClose,
}: AssistantChatHeaderProps) {
  return (
    <>
      <div
        onMouseDown={(e) => {
          if (e.button !== 0 || isMobile) return;
          onWindowDragStart(e.clientX, e.clientY);
        }}
        onTouchStart={(e) => {
          if (isMobile) return;
          if (e.touches.length > 0) {
            onWindowDragStart(e.touches[0].clientX, e.touches[0].clientY);
          }
        }}
        title={isMobile ? undefined : 'Nhấn giữ để kéo di chuyển cửa sổ chat khắp màn hình'}
        className={`flex flex-col border-b border-indigo-100 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 px-3.5 py-2.5 text-white select-none ${
          isMobile ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {isMobile && (
          <div className="w-12 h-1 bg-white/40 rounded-full mx-auto mb-1.5 sm:hidden" />
        )}

        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm shadow-inner">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-extrabold text-sm truncate">Trợ Lý AI H2 MilkTea</h3>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              </div>
              <div className="flex items-center gap-1 text-[11px] text-indigo-100 font-medium truncate">
                <span className="opacity-75">📍 Đang ở:</span>
                <span className="font-bold underline decoration-indigo-300">{pageName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-1">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={onStartNewChat}
              className="flex h-7 items-center gap-1 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:scale-95 text-white text-[11px] font-bold"
              title="Tạo cuộc trò chuyện mới"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mới</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={onToggleHistoryPanel}
              className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 text-white ${
                showHistoryPanel ? 'bg-white/30 ring-1 ring-white' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Xem lịch sử các cuộc trò chuyện"
            >
              <Clock className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={onClearCurrentChat}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-rose-500/80 active:scale-95 text-white transition-colors"
              title="Xóa lịch sử trò chuyện hiện tại"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>

            {!isMobile && hasCustomWindowPosition && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={onResetWindowPosition}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
                title="Gắn lại cửa sổ về góc mặc định"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            {!isMobile && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={onToggleMaximize}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
                title={isMaximized ? 'Thu nhỏ lại kích thước chuẩn' : 'Mở rộng khung chat tối đa'}
              >
                {isMaximized ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
              title="Đóng trợ lý"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {showHistoryPanel && (
        <div className="border-b border-indigo-100 bg-indigo-50/90 dark:bg-slate-900 p-3 max-h-52 overflow-y-auto space-y-1.5 animate-in fade-in">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-900 dark:text-indigo-200 mb-1">
            <span>🕒 Lịch sử cuộc trò chuyện gần đây ({sessions.length}/10)</span>
            <button
              type="button"
              onClick={onCloseHistoryPanel}
              className="text-[11px] text-indigo-600 hover:underline"
            >
              Đóng
            </button>
          </div>
          {sessions.length === 0 ? (
            <div className="text-xs text-gray-500 py-2 text-center">
              Chưa có cuộc trò chuyện nào được lưu.
            </div>
          ) : (
            sessions.map((sess) => (
              <div
                key={sess.id}
                onClick={() => onSelectSession(sess)}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer transition-all ${
                  sess.id === currentSessionId
                    ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                    : 'bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-200 border-gray-200 hover:border-indigo-300'
                }`}
              >
                <div className="truncate flex-1 pr-2">
                  <div className="truncate">{sess.title}</div>
                  <div
                    className={`text-[10px] ${
                      sess.id === currentSessionId ? 'text-indigo-100' : 'text-gray-400'
                    }`}
                  >
                    {sess.updatedAt} · {sess.messages.length} tin nhắn
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => onDeleteSession(e, sess.id)}
                  className={`p-1 rounded hover:bg-rose-500 hover:text-white transition-colors ${
                    sess.id === currentSessionId ? 'text-indigo-100' : 'text-gray-400'
                  }`}
                  title="Xóa phiên trò chuyện này"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}
