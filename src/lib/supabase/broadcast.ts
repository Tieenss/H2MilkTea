/**
 * Gửi sự kiện Supabase Realtime Broadcast kèm timeout cứng để tránh treo API route
 * khi kết nối WebSocket gặp sự cố hoặc CHANNEL_ERROR.
 */
export async function broadcastWithTimeout(
  supabase: any,
  topic: string,
  event: string,
  payload: Record<string, unknown>,
  timeoutMs = 1500
): Promise<boolean> {
  if (!supabase || typeof supabase.channel !== 'function' || !topic || !event) {
    return false;
  }

  let channel: any = null;
  try {
    channel = supabase.channel(topic);
    if (!channel) return false;

    const subscribed = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };

      const timer = setTimeout(() => finish(false), timeoutMs);

      if (typeof channel.subscribe !== 'function') {
        finish(true);
        return;
      }

      channel.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          finish(true);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          finish(false);
        }
      });
    });

    if (!subscribed || typeof channel.send !== 'function') {
      return false;
    }

    await channel.send({
      type: 'broadcast',
      event,
      payload,
    });

    return true;
  } catch {
    return false;
  } finally {
    if (channel && typeof supabase.removeChannel === 'function') {
      await supabase.removeChannel(channel).catch(() => {});
    }
  }
}
