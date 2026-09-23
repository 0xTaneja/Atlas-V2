export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const body = await r.json();
  if (!r.ok)
    throw new Error(body.error || "This request could not be completed.");
  return body;
}
