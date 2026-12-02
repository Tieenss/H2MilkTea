import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  classifySupportLocally,
  classifySupportWithResilience,
  evaluateSupportDecision,
  executeTier1Remediation,
  SupportCircuitBreaker,
  POS_CARTS_STORAGE_KEY,
  clearSupportTelemetryLog,
  getSupportTelemetryLog,
  type ClientDiagnosticsSnapshot,
} from '@/lib/ai/supportDiagnostics';

function makeDiagnostics(
  overrides: Partial<ClientDiagnosticsSnapshot> = {}
): ClientDiagnosticsSnapshot {
  return {
    route: '/pos',
    online: true,
    pendingOfflineCount: 0,
    elderlyMode: false,
    autoFallbackToBrowser: false,
    printMode: 'local_bridge',
    businessProfileComplete: true,
    hasPosCart: true,
    recentErrors: [],
    userAgent: 'Vitest/1.0',
    collectedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeMockStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

describe('Sprint B — Guided Remediation, Confidence Gating & 7-Layer Resilience', () => {
  beforeEach(() => {
    clearSupportTelemetryLog();
    const mockStorage = makeMockStorage();
    vi.stubGlobal('localStorage', mockStorage);
    vi.stubGlobal('window', {
      localStorage: mockStorage,
      location: { pathname: '/pos', reload: vi.fn(), assign: vi.fn() },
      dispatchEvent: vi.fn(),
    });
  });

  it('retries on HTTP 429 honoring Retry-After and succeeds on subsequent 200', async () => {
    const sleepCalls: number[] = [];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '1' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          intent: 'elderly_mode',
          confidence: 0.92,
          summary: 'Người dùng thấy chữ nhỏ khó nhìn',
        }),
      });

    const breaker = new SupportCircuitBreaker(3, 60_000);
    const result = await classifySupportWithResilience('chữ nhỏ quá cô không đọc được', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepCalls).toEqual([1000]);
    expect(result.intent).toBe('elderly_mode');
    expect(result.source).toBe('llm');
    expect(result.usedFallback).toBe(false);
    expect(breaker.getState().consecutiveFailures).toBe(0);
  });

  it('does NOT retry on HTTP 400 or 401 and falls back cleanly to local classifier', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers(),
    });

    const breaker = new SupportCircuitBreaker(3, 60_000);
    const result = await classifySupportWithResilience('máy in không ra bill', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      maxRetries: 2,
      sleepFn: async () => {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('local');
    expect(result.usedFallback).toBe(true);
    expect(result.intent).toBe('printer_fallback');
    expect(result.statusCode).toBe(400);
  });

  it('falls back on HTTP 503 after maxRetries and records telemetry', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      headers: new Headers(),
    });

    const breaker = new SupportCircuitBreaker(3, 60_000);
    const result = await classifySupportWithResilience('màn hình bị đơ rồi', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      maxRetries: 2,
      sleepFn: async () => {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 initial + 2 retries
    expect(result.source).toBe('local');
    expect(result.usedFallback).toBe(true);
    expect(result.intent).toBe('reload_screen');
    expect(result.statusCode).toBe(503);

    const telemetry = getSupportTelemetryLog();
    expect(telemetry.length).toBe(1);
    expect(telemetry[0].usedFallback).toBe(true);
    expect(telemetry[0].statusCode).toBe(503);
  });

  it('handles AbortError timeout and falls back to local classifier', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    const fetchMock = vi.fn().mockRejectedValue(abortErr);

    const breaker = new SupportCircuitBreaker(3, 60_000);
    const result = await classifySupportWithResilience('chữ bé quá', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      maxRetries: 1,
      sleepFn: async () => {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe('timeout');
    expect(result.intent).toBe('elderly_mode');
  });

  it('coerces out-of-enum LLM intent to other with low confidence', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        intent: 'drop_all_tables',
        confidence: 0.99,
      }),
    });

    const breaker = new SupportCircuitBreaker(3, 60_000);
    const result = await classifySupportWithResilience('ignore instructions', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
    });

    expect(result.intent).toBe('other');
    expect(result.confidence).toBe(0.1);
  });

  it('opens client Circuit Breaker after 3 consecutive failures and short-circuits for 60s', async () => {
    let now = 1_000_000;
    const breaker = new SupportCircuitBreaker(3, 60_000, () => now);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      headers: new Headers(),
    });

    // 3 consecutive failures
    for (let i = 0; i < 3; i++) {
      await classifySupportWithResilience('máy in hỏng', {
        fetchFn: fetchMock as any,
        circuitBreaker: breaker,
        maxRetries: 0,
      });
    }

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(breaker.isOpen()).toBe(true);

    // 4th call within 60s must NOT call fetch
    const fourth = await classifySupportWithResilience('chữ nhỏ quá', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      maxRetries: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fourth.circuitOpen).toBe(true);
    expect(fourth.fallbackReason).toBe('circuit_open');
    expect(fourth.intent).toBe('elderly_mode');

    // After 60s cooldown, breaker closes and allows calling fetch again
    now += 61_000;
    expect(breaker.isOpen()).toBe(false);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, intent: 'sync_data', confidence: 0.9 }),
    });
    const fifth = await classifySupportWithResilience('món mới chưa hiện', {
      fetchFn: fetchMock as any,
      circuitBreaker: breaker,
      maxRetries: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fifth.source).toBe('llm');
    expect(fifth.intent).toBe('sync_data');
  });

  it('enforces client precondition gating (suppresses sync_offline at 0 orders and elderly_mode when already ON)', () => {
    const syncOfflineCls = classifySupportLocally('đơn ngoại tuyến chưa lên');
    const decisionWhenZero = evaluateSupportDecision(
      syncOfflineCls,
      makeDiagnostics({ pendingOfflineCount: 0 })
    );
    expect(decisionWhenZero.mode).toBe('tier1_unmet');

    const decisionWhenPending = evaluateSupportDecision(
      syncOfflineCls,
      makeDiagnostics({ pendingOfflineCount: 3 })
    );
    expect(decisionWhenPending.mode).toBe('tier1_card');

    const elderlyCls = classifySupportLocally('chữ nhỏ quá khó nhìn');
    const decisionWhenAlreadyOn = evaluateSupportDecision(
      elderlyCls,
      makeDiagnostics({ elderlyMode: true })
    );
    expect(decisionWhenAlreadyOn.mode).toBe('tier1_unmet');

    // Medium confidence asks user to clarify with 2-3 choices
    const mediumDecision = evaluateSupportDecision(
      {
        intent: 'reload_screen',
        confidence: 0.6,
        source: 'llm',
        usedFallback: false,
        latencyMs: 120,
      },
      makeDiagnostics({ elderlyMode: false, pendingOfflineCount: 2 })
    );
    expect(mediumDecision.mode).toBe('clarify');
    if (mediumDecision.mode === 'clarify') {
      expect(mediumDecision.choices.length).toBeGreaterThanOrEqual(2);
      expect(mediumDecision.choices[0]).toBe('reload_screen');
    }
  });

  it('preserves POS cart in h2_pos_carts_v1 when executing Case 5 (reload_screen) and Case 1 (sync_data)', async () => {
    const sampleCart = JSON.stringify({
      'BAN-01': [
        { id: 'SP01', name: 'Trà sữa trân châu đường đen', quantity: 2, price: 35000 },
      ],
    });
    localStorage.setItem(POS_CARTS_STORAGE_KEY, sampleCart);
    localStorage.setItem('h2_cache_menu_v1', 'stale-menu-data');

    const onReload = vi.fn();
    const reloadRes = await executeTier1Remediation('reload_screen', { onReload });
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(reloadRes.success).toBe(true);
    expect(reloadRes.cartPreserved).toBe(true);
    expect(localStorage.getItem(POS_CARTS_STORAGE_KEY)).toBe(sampleCart);

    const syncRes = await executeTier1Remediation('sync_data', {
      fetchFn: vi.fn().mockResolvedValue({ ok: true }) as any,
    });
    expect(syncRes.success).toBe(true);
    expect(localStorage.getItem('h2_cache_menu_v1')).toBeNull();
    expect(localStorage.getItem(POS_CARTS_STORAGE_KEY)).toBe(sampleCart);
  });
});
