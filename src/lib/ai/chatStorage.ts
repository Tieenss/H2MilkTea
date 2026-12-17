export const GLOBAL_SESSIONS_PREFIX = 'h2_global_assistant_sessions_v2:';
export const GLOBAL_MESSAGES_PREFIX = 'h2_global_assistant_messages_v2:';
export const POS_CHAT_PREFIX = 'h2-pos-ai-chat-v2:';

export const LEGACY_UNSCOPED_CHAT_KEYS = [
  'h2_global_assistant_sessions_v1',
  'h2_global_assistant_messages',
  'h2_global_assistant_history',
] as const;

export const LEGACY_POS_CHAT_PREFIX = 'h2-pos-ai-chat:';

export type StorageLike = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;
export type RemovableStorageLike = Pick<Storage, 'length' | 'key' | 'removeItem'>;

function getBrowserLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Chuẩn hóa khóa định danh tài khoản dùng làm namespace lưu trữ cục bộ.
 * Trả về null nếu không xác định được tài khoản hợp lệ.
 */
export function resolveChatAccountKey(userData: Record<string, unknown> | null | undefined): string | null {
  if (!userData || typeof userData !== 'object') return null;

  const candidates = [
    userData.username,
    userData.id,
    userData.email,
    userData.Email,
    userData['Mã nhân viên'],
  ];

  for (const raw of candidates) {
    if (typeof raw !== 'string' && typeof raw !== 'number') continue;
    const normalized = String(raw)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);

    if (normalized.length > 0) {
      return normalized;
    }
  }

  return null;
}

export function getGlobalChatStorageKeys(accountKey: string): {
  sessionsKey: string;
  messagesKey: string;
} {
  return {
    sessionsKey: `${GLOBAL_SESSIONS_PREFIX}${accountKey}`,
    messagesKey: `${GLOBAL_MESSAGES_PREFIX}${accountKey}`,
  };
}

export function getPosChatStorageKey(accountKey: string, tableName: string): string {
  return `${POS_CHAT_PREFIX}${accountKey}:${tableName}`;
}

/**
 * Xóa toàn bộ key chat AI legacy không gắn tài khoản (tránh rò rỉ dữ liệu giữa các ca).
 * Không bao giờ migrate key legacy sang tài khoản mới (fail-closed).
 */
export function purgeLegacyUnscopedChatStorage(
  storage: RemovableStorageLike | null = getBrowserLocalStorage()
): number {
  if (!storage) return 0;

  let removed = 0;
  try {
    const keysToRemove = new Set<string>(LEGACY_UNSCOPED_CHAT_KEYS);
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(LEGACY_POS_CHAT_PREFIX)) {
        keysToRemove.add(k);
      }
    }

    for (const k of keysToRemove) {
      // Đếm key thực sự tồn tại nếu storage hỗ trợ kiểm tra qua key/getItem
      let existed = false;
      for (let i = 0; i < storage.length; i++) {
        if (storage.key(i) === k) {
          existed = true;
          break;
        }
      }
      if (existed) {
        storage.removeItem(k);
        removed += 1;
      }
    }
  } catch {
    // Bỏ qua nếu localStorage bị hạn chế
  }

  return removed;
}

export function loadScopedGlobalChat<TMsg, TSess>(
  accountKey: string,
  storage: Pick<StorageLike, 'getItem'> | null = getBrowserLocalStorage()
): { messages: TMsg[]; sessions: TSess[] } {
  if (!storage || !accountKey) {
    return { messages: [], sessions: [] };
  }

  const { sessionsKey, messagesKey } = getGlobalChatStorageKeys(accountKey);
  let messages: TMsg[] = [];
  let sessions: TSess[] = [];

  try {
    const rawSessions = storage.getItem(sessionsKey);
    if (rawSessions) {
      const parsedSessions = JSON.parse(rawSessions);
      if (Array.isArray(parsedSessions)) {
        sessions = parsedSessions as TSess[];
      }
    }
  } catch {
    sessions = [];
  }

  try {
    const rawMessages = storage.getItem(messagesKey);
    if (rawMessages) {
      const parsedMessages = JSON.parse(rawMessages);
      if (Array.isArray(parsedMessages)) {
        messages = parsedMessages as TMsg[];
      }
    }
  } catch {
    messages = [];
  }

  return { messages, sessions };
}

export function saveScopedGlobalChatMessages<TMsg>(
  accountKey: string,
  messages: TMsg[],
  storage: Pick<StorageLike, 'setItem'> | null = getBrowserLocalStorage()
): void {
  if (!storage || !accountKey) return;
  try {
    const { messagesKey } = getGlobalChatStorageKeys(accountKey);
    storage.setItem(messagesKey, JSON.stringify(messages));
  } catch {
    // Bỏ qua lỗi quota hoặc hạn chế storage
  }
}

export function saveScopedGlobalChatSessions<TSess>(
  accountKey: string,
  sessions: TSess[],
  storage: Pick<StorageLike, 'setItem'> | null = getBrowserLocalStorage()
): void {
  if (!storage || !accountKey) return;
  try {
    const { sessionsKey } = getGlobalChatStorageKeys(accountKey);
    storage.setItem(sessionsKey, JSON.stringify(sessions));
  } catch {
    // Bỏ qua lỗi quota hoặc hạn chế storage
  }
}
