import { z } from "zod";
import { GEO_ENDPOINT } from "../shared/spaces";
import {
  proposalContentSchema,
  type ProposalContent,
} from "../shared/proposal-content";
const uuid = z
  .string()
  .regex(/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
export const proposalRequestSchema = z.object({
  id: uuid,
  spaceId: uuid,
  cursor: z.string().min(1).max(2000).optional(),
});
export class ProposalContentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const canonical = (id: string) => id.replaceAll("-", "").toLowerCase();
const statusSchema = z.object({
  proposalId: z.string(),
  spaceId: z.string(),
  proposalVersion: z.number().int(),
  status: z.string(),
});
/** Bounded, shared cache: opening cards never triggers a source-wide rescan. */
export function createProposalReader(
  fetcher: typeof fetch = fetch,
  now = Date.now,
) {
  const cache = new Map<
    string,
    { expires: number; value: Promise<ProposalContent> }
  >();
  let active = 0;
  async function request(path: string) {
    const response = await fetcher(new URL(path, GEO_ENDPOINT), {
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new ProposalContentError(
        response.status === 404 ? 404 : 502,
        response.status === 404
          ? "Geo has not made this proposal’s data available yet."
          : response.status === 422
            ? "Geo could not decode this proposal’s data."
            : "Geo could not load the proposed data. Try again shortly.",
      );
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing response");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 8 * 1024 * 1024) throw new Error("Source page too large");
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }
  return async (input: unknown): Promise<ProposalContent> => {
    const parsed = proposalRequestSchema.safeParse(input);
    if (!parsed.success)
      throw new ProposalContentError(
        400,
        "Invalid proposal or space reference.",
      );
    const { id, spaceId, cursor } = parsed.data;
    const key = JSON.stringify([
      canonical(id),
      canonical(spaceId),
      cursor ?? "",
    ]);
    const hit = cache.get(key);
    if (hit && hit.expires > now()) return hit.value;
    if (active >= 6)
      throw new ProposalContentError(
        503,
        "Proposal readers are busy. Please try again shortly.",
      );
    for (const [k, v] of cache) if (v.expires <= now()) cache.delete(k);
    if (cache.size >= 60) cache.delete(cache.keys().next().value!);
    active++;
    const value = (async () => {
      try {
        const status = statusSchema.parse(
          await request(`/proposals/${id}/status`),
        );
        if (
          canonical(status.proposalId) !== canonical(id) ||
          canonical(status.spaceId) !== canonical(spaceId)
        )
          throw new ProposalContentError(
            409,
            "Geo returned a different proposal or space.",
          );
        const params = new URLSearchParams({
          spaceId,
          limit: "20",
          ...(cursor ? { cursor } : {}),
        });
        const data = proposalContentSchema.parse(
          await request(`/versioned/proposals/${id}/diff?${params}`),
        );
        if (
          canonical(data.proposalId) !== canonical(id) ||
          canonical(data.spaceId) !== canonical(spaceId)
        )
          throw new ProposalContentError(
            409,
            "The proposed data does not match this proposal.",
          );
        if (
          data.pagination.hasMore &&
          (!data.pagination.cursor || data.pagination.cursor === cursor)
        )
          throw new Error("Pagination did not advance");
        return {
          ...data,
          fetchedAt: new Date(now()).toISOString(),
          version: status.proposalVersion,
          status: status.status,
        };
      } catch (e) {
        if (e instanceof ProposalContentError) throw e;
        throw new ProposalContentError(
          502,
          "Geo’s proposed data is temporarily unavailable. Please retry or open it in Geo.",
        );
      } finally {
        active--;
      }
    })();
    cache.set(key, { value, expires: now() + 5 * 60_000 });
    try {
      return await value;
    } catch (e) {
      cache.delete(key);
      throw e;
    }
  };
}
export const readProposalContent = createProposalReader();
