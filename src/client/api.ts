/** Calls the server's API. Throws an Error with a message that can be shown to the player. */
export async function api<T = unknown>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, { method, headers: data === undefined ? undefined : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) });
  } catch {
    throw new Error('No connection to the server. Check your network and try again.');
  }
  const reply = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(reply.error ?? 'Something went wrong. Try again.'), { status: res.status });
  return reply;
}
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');
