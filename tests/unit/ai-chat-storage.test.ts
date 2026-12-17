import { describe, expect, it } from 'vitest';
import {
  resolveChatAccountKey,
  getGlobalChatStorageKeys,
  getPosChatStorageKey,
  purgeLegacyUnscopedChatStorage,
  loadScopedGlobalChat,
  saveScopedGlobalChatMessages,
  saveScopedGlobalChatSessions,
  LEGACY_UNSCOPED_CHAT_KEYS,
  type StorageLike,
} from '@/lib/ai/chatStorage';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { snapshot: () => Record<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    snapshot() {
      return Object.fromEntries(store.entries());
    },
  };
}

describe('AI chat storage isolation (Method 1)', () => {
  it('resolveChatAccountKey prioritizes username -> id -> email -> Email -> Mã nhân viên and normalizes', () => {
    expect(
      resolveChatAccountKey({
        username: ' Admin@H2 ',
        id: 'uuid-1',
        email: 'a@b.com',
        Email: 'A2@B.COM',
        'Mã nhân viên': 'NV001',
      })
    ).toBe('admin_h2');

    expect(
      resolveChatAccountKey({
        id: 'User-UUID_123',
        email: 'cashier@h2.com',
      })
    ).toBe('user-uuid_123');

    expect(
      resolveChatAccountKey({
        email: 'ThuNgan.Ca1@h2milktea.vn',
      })
    ).toBe('thungan_ca1_h2milktea_vn');

    expect(
      resolveChatAccountKey({
        Email: 'NV02@H2.VN',
      })
    ).toBe('nv02_h2_vn');

    expect(
      resolveChatAccountKey({
        'Mã nhân viên': 'NV-009',
      })
    ).toBe('nv-009');

    expect(resolveChatAccountKey(null)).toBeNull();
    expect(resolveChatAccountKey(undefined)).toBeNull();
    expect(resolveChatAccountKey({})).toBeNull();
    expect(resolveChatAccountKey({ username: '   @@@   ' })).toBeNull();
  });

  it('produces isolated global and POS storage keys per account', () => {
    const adminKeys = getGlobalChatStorageKeys('admin');
    const cashierKeys = getGlobalChatStorageKeys('thungan1');

    expect(adminKeys.sessionsKey).toBe('h2_global_assistant_sessions_v2:admin');
    expect(adminKeys.messagesKey).toBe('h2_global_assistant_messages_v2:admin');
    expect(adminKeys.sessionsKey).not.toBe(cashierKeys.sessionsKey);
    expect(adminKeys.messagesKey).not.toBe(cashierKeys.messagesKey);

    expect(getPosChatStorageKey('admin', 'Bàn 01')).toBe('h2-pos-ai-chat-v2:admin:Bàn 01');
    expect(getPosChatStorageKey('thungan1', 'Bàn 01')).toBe('h2-pos-ai-chat-v2:thungan1:Bàn 01');
  });

  it('purgeLegacyUnscopedChatStorage removes all legacy unscoped keys while preserving v2 & UI layout keys', () => {
    const storage = createMemoryStorage({
      h2_global_assistant_sessions_v1: '[{"id":"old"}]',
      h2_global_assistant_messages: '[{"role":"user","content":"doanh thu"}]',
      h2_global_assistant_history: '[{"role":"user","content":"doanh thu"}]',
      'h2-pos-ai-chat:Bàn 01': '[{"role":"user","content":"bàn 1"}]',
      'h2-pos-ai-chat:Bàn 02': '[{"role":"user","content":"bàn 2"}]',
      'h2_global_assistant_sessions_v2:admin': '[{"id":"s1"}]',
      'h2_global_assistant_messages_v2:admin': '[{"role":"assistant","content":"ok"}]',
      'h2-pos-ai-chat-v2:admin:Bàn 01': '[{"role":"user","content":"keep"}]',
      h2_global_assistant_size: '{"width":420,"height":560}',
    });

    const removedCount = purgeLegacyUnscopedChatStorage(storage);
    expect(removedCount).toBe(5);

    const remaining = storage.snapshot();
    for (const legacyKey of LEGACY_UNSCOPED_CHAT_KEYS) {
      expect(remaining[legacyKey]).toBeUndefined();
    }
    expect(remaining['h2-pos-ai-chat:Bàn 01']).toBeUndefined();
    expect(remaining['h2-pos-ai-chat:Bàn 02']).toBeUndefined();

    expect(remaining['h2_global_assistant_sessions_v2:admin']).toBeDefined();
    expect(remaining['h2_global_assistant_messages_v2:admin']).toBeDefined();
    expect(remaining['h2-pos-ai-chat-v2:admin:Bàn 01']).toBeDefined();
    expect(remaining['h2_global_assistant_size']).toBeDefined();
  });

  it('isolates shared POS browser conversations across Admin -> Logout -> Cashier -> Admin login cycle', () => {
    const storage = createMemoryStorage({
      // Simulate leftover legacy unscoped history from before the upgrade
      h2_global_assistant_messages: JSON.stringify([
        { role: 'user', content: 'doanh thu hôm nay' },
        { role: 'assistant', content: 'Doanh thu hôm nay là 12.500.000đ' },
      ]),
    });

    // Step 1: Legacy unscoped keys are purged and NOT migrated into Admin
    purgeLegacyUnscopedChatStorage(storage);
    expect(loadScopedGlobalChat('admin', storage)).toEqual({ messages: [], sessions: [] });

    // Step 2: Admin asks sensitive financial info
    const adminMessages = [
      { role: 'user', content: 'giá vốn trà sữa' },
      { role: 'assistant', content: 'Giá vốn ly trà sữa là 9.200đ' },
    ];
    const adminSessions = [{ id: 'sess_admin_1', title: 'giá vốn trà sữa', updatedAt: '08:00', messages: adminMessages }];
    saveScopedGlobalChatMessages('admin', adminMessages, storage);
    saveScopedGlobalChatSessions('admin', adminSessions, storage);

    // Step 3: Admin logs out (purge runs again) and Cashier logs in on the same POS device
    purgeLegacyUnscopedChatStorage(storage);
    const cashierLoaded = loadScopedGlobalChat('thungan1', storage);
    expect(cashierLoaded.messages).toEqual([]);
    expect(cashierLoaded.sessions).toEqual([]);

    // Step 4: Cashier chats normal POS order
    const cashierMessages = [
      { role: 'user', content: 'thêm 1 trà đào vào bàn 2' },
      { role: 'assistant', content: 'Đã thêm 1 Trà đào cam sả vào Bàn 2' },
    ];
    const cashierSessions = [{ id: 'sess_cashier_1', title: 'thêm 1 trà đào vào bàn 2', updatedAt: '08:15', messages: cashierMessages }];
    saveScopedGlobalChatMessages('thungan1', cashierMessages, storage);
    saveScopedGlobalChatSessions('thungan1', cashierSessions, storage);

    // Step 5: Admin logs back in on same device and recovers own chat without seeing Cashier's chat
    const adminReloaded = loadScopedGlobalChat<typeof adminMessages[number], typeof adminSessions[number]>('admin', storage);
    expect(adminReloaded.messages).toEqual(adminMessages);
    expect(adminReloaded.sessions).toEqual(adminSessions);

    const cashierReloaded = loadScopedGlobalChat<typeof cashierMessages[number], typeof cashierSessions[number]>('thungan1', storage);
    expect(cashierReloaded.messages).toEqual(cashierMessages);
    expect(cashierReloaded.sessions).toEqual(cashierSessions);
  });
});
