import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import type { Curator, Snapshot } from "../shared/model";
import { graphql } from "./geo";
import {
  DATA,
  ROOT,
  AVATARS,
  AVATAR_THUMBNAILS,
  readJson,
  writeJson,
} from "./files";

sharp.concurrency(1);
sharp.cache({ memory: 16, files: 8, items: 32 });

export interface AvatarProfile {
  id: string;
  avatar: {
    pageInfo: { hasNextPage: boolean };
    nodes: {
      id: string;
      spaceId: string;
      toEntity: {
        id: string;
        image: {
          pageInfo: { hasNextPage: boolean };
          nodes: { text: string | null; spaceId: string }[];
        };
      } | null;
    }[];
  };
}
export type AvatarStatus = NonNullable<Curator["avatarSource"]>["status"];
type Selection = {
  status: AvatarStatus;
  url?: string;
  imageEntityId?: string;
  detail: string;
};

/** Only content-addressed IPFS media is fetched by the server; upstream URLs
 * cannot turn this import into an arbitrary HTTP/file request. */
export function ipfsImageUri(raw: string): string | null {
  let path: string;
  try {
    const value = raw.trim();
    if (value.startsWith("ipfs://"))
      path = value.slice(7).replace(/^ipfs\//, "");
    else {
      const url = new URL(value);
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.port
      )
        return null;
      const marker = url.pathname.indexOf("/ipfs/");
      if (marker >= 0) path = url.pathname.slice(marker + 6);
      else {
        const parts = url.hostname.split(".ipfs.");
        if (parts.length !== 2) return null;
        path = parts[0] + url.pathname;
      }
    }
    const [cid, ...parts] = path.split("/");
    if (!/^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/.test(cid))
      return null;
    const suffix = parts
      .filter(Boolean)
      .map((part) => {
        const decoded = decodeURIComponent(part);
        if (
          decoded === "." ||
          decoded === ".." ||
          /[\\/\x00-\x1f?#]/.test(decoded)
        )
          throw new Error("Invalid IPFS path");
        return encodeURIComponent(decoded);
      })
      .join("/");
    return `ipfs://${cid}${suffix ? "/" + suffix : ""}`;
  } catch {
    return null;
  }
}

export function selectGeoAvatar(
  curator: Curator,
  profile?: AvatarProfile,
): Selection {
  if (!curator.profileId)
    return {
      status: "unresolved",
      detail: "No verified Geo profile link; existing image retained.",
    };
  if (!profile)
    return {
      status: "unavailable",
      detail: "Geo did not return the linked profile; existing image retained.",
    };
  if (
    profile.avatar.pageInfo.hasNextPage ||
    profile.avatar.nodes.some((r) => r.toEntity?.image.pageInfo.hasNextPage)
  )
    return {
      status: "unavailable",
      detail: "Avatar metadata is incomplete; existing image retained.",
    };
  if (!profile.avatar.nodes.length)
    return {
      status: "none",
      detail: "No avatar relation is published on this Geo profile.",
    };
  const own = profile.avatar.nodes.filter((r) =>
    curator.accountIds.includes(r.spaceId),
  );
  const rows = own.length ? own : profile.avatar.nodes;
  const candidates = new Map<string, { url: string; imageEntityId: string }>();
  let unsupported = false;
  for (const row of rows) {
    if (!row.toEntity) continue;
    const local = row.toEntity.image.nodes.filter(
      (v) => v.spaceId === row.spaceId,
    );
    for (const v of local.length ? local : row.toEntity.image.nodes) {
      if (!v.text?.trim()) continue;
      const url = ipfsImageUri(v.text);
      if (!url) {
        unsupported = true;
        continue;
      }
      candidates.set(url, { url, imageEntityId: row.toEntity.id });
    }
  }
  if (unsupported)
    return {
      status: "unavailable",
      detail: "Source avatar uses an unsupported URL; existing image retained.",
    };
  if (!candidates.size)
    return {
      status: "unavailable",
      detail:
        "Geo has an avatar relation but no usable image URL; existing image retained.",
    };
  if (candidates.size > 1)
    return {
      status: "ambiguous",
      detail:
        "Geo returns multiple avatar images without a unique authoritative choice; existing image retained.",
    };
  return {
    status: "available",
    ...candidates.values().next().value!,
    detail: "Current profile image from Geo.",
  };
}

export async function fetchAvatarProfiles(
  ids: string[],
  onBatch?: (rows: AvatarProfile[]) => Promise<void>,
) {
  const profiles = new Map<string, AvatarProfile>();
  const errors: string[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const wanted = ids.slice(offset, offset + 50);
    try {
      const r = await graphql<{
        entitiesConnection: { nodes: AvatarProfile[] };
      }>(
        `
          query AtlasAvatars($ids: [UUID!]!) {
            entitiesConnection(first: 100, filter: { id: { in: $ids } }) {
              nodes {
                id
                avatar: relations(
                  first: 100
                  filter: { typeId: { is: "1155befffad549b7a2e0da4777b8792c" } }
                ) {
                  pageInfo {
                    hasNextPage
                  }
                  nodes {
                    id
                    spaceId
                    toEntity {
                      id
                      image: values(
                        first: 100
                        filter: {
                          propertyId: { is: "8a743832c0944a62b6650c3cc2f9c7bc" }
                        }
                      ) {
                        pageInfo {
                          hasNextPage
                        }
                        nodes {
                          text
                          spaceId
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        `,
        { ids: wanted },
      );
      for (const row of r.entitiesConnection.nodes) profiles.set(row.id, row);
      await onBatch?.(r.entitiesConnection.nodes);
    } catch {
      errors.push(
        `Avatar metadata batch ${offset / 50 + 1} unavailable (${wanted.length} profiles).`,
      );
    }
  }
  return { profiles, errors };
}

const GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
  "https://w3s.link/ipfs/",
];
const MAX_BYTES = 20 * 1024 * 1024;
// Accept high-resolution source portraits while bounding decode size. Warnings
// in otherwise decodable JPEGs are tolerated; actual decode errors still fail.
const imageInput = {
  limitInputPixels: 80_000_000,
  pages: 1,
  failOn: "error" as const,
};
const imageFormats = new Set([
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "heif",
  "tiff",
]);
async function boundedImage(response: Response) {
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > MAX_BYTES
  )
    throw new Error("Image unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      bytes += r.value.length;
      if (bytes > MAX_BYTES) throw new Error("Image exceeds import limit");
      chunks.push(r.value);
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  }
  if (!bytes) throw new Error("Empty image");
  const data = Buffer.concat(chunks);
  const meta = await sharp(data, imageInput).metadata();
  if (!meta.format || !imageFormats.has(meta.format))
    throw new Error("Unsupported image format");
  return data;
}
function allowedGateway(url: URL) {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    (["ipfs.io", "gateway.pinata.cloud", "w3s.link", "dweb.link"].includes(
      url.hostname,
    ) ||
      url.hostname.endsWith(".ipfs.w3s.link") ||
      url.hostname.endsWith(".ipfs.dweb.link"))
  );
}
async function fetchGateway(url: string, signal: AbortSignal) {
  for (let redirects = 0; redirects < 3; redirects++) {
    const target = new URL(url);
    if (!allowedGateway(target))
      throw new Error("Unsupported gateway redirect");
    const res = await fetch(target, { signal, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new Error("Missing redirect");
      url = new URL(location, target).href;
      continue;
    }
    return boundedImage(res);
  }
  throw new Error("Too many redirects");
}
async function downloadIpfs(uri: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    return await Promise.any(
      GATEWAYS.map((base) =>
        fetchGateway(base + uri.slice(7), controller.signal),
      ),
    );
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
async function validCachedImage(path: string) {
  try {
    const metadata = await sharp(path).metadata();
    return Boolean(
      metadata.width && metadata.height && metadata.format === "webp",
    );
  } catch {
    return false;
  }
}
/** Profile cover banners share the avatar pipeline and the public image cache,
 * at banner proportions and without a thumbnail. */
export async function cacheGeoCover(uri: string) {
  if (ipfsImageUri(uri) !== uri) throw new Error("Invalid canonical IPFS URI");
  const key = createHash("sha256").update(uri).digest("hex");
  const name = `${key}.webp`,
    full = resolve(AVATARS, "covers", name);
  if (await validCachedImage(full)) return `/avatars/covers/${name}`;
  const data = await downloadIpfs(uri);
  const bytes = await sharp(data, imageInput)
    .rotate()
    .resize({
      width: 1600,
      height: 640,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();
  await mkdir(resolve(AVATARS, "covers"), { recursive: true });
  await writeFile(full, bytes);
  return `/avatars/covers/${name}`;
}
export async function cacheGeoAvatar(uri: string) {
  if (ipfsImageUri(uri) !== uri) throw new Error("Invalid canonical IPFS URI");
  const key = createHash("sha256").update(uri).digest("hex");
  const name = `${key}.webp`,
    full = resolve(AVATARS, "geo", name),
    small = resolve(AVATAR_THUMBNAILS, "geo", `${name}.webp`);
  if ((await validCachedImage(full)) && (await validCachedImage(small)))
    return `/avatars/geo/${name}`;
  // Reuse the existing content-addressed original before querying gateways.
  const [cid, ...parts] = uri.slice(7).split("/");
  let data: Buffer | undefined;
  if (!parts.length) {
    const directory = resolve(AVATARS, "ipfs");
    const names = await readdir(directory).catch(() => []);
    for (const local of names.filter((n) => n.startsWith(cid + "."))) {
      try {
        const candidate = await readFile(resolve(directory, local));
        const meta = await sharp(candidate, imageInput).metadata();
        if (meta.format && imageFormats.has(meta.format)) {
          data = candidate;
          break;
        }
      } catch {
        /* Try the source if the imported cache is broken. */
      }
    }
  }
  data ??= await downloadIpfs(uri);
  const image = sharp(data, imageInput).rotate();
  const fullBytes = await image
    .clone()
    .resize({
      width: 512,
      height: 512,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 88 })
    .toBuffer();
  const smallBytes = await image
    .clone()
    .resize({
      width: 192,
      height: 192,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();
  await mkdir(resolve(AVATARS, "geo"), { recursive: true });
  await mkdir(resolve(AVATAR_THUMBNAILS, "geo"), { recursive: true });
  await writeFile(full, fullBytes);
  await writeFile(small, smallBytes);
  return `/avatars/geo/${name}`;
}

function avatarCoverage(snapshot: Snapshot) {
  const records = snapshot.curators
    .map((c) => c.avatarSource)
    .filter((v): v is NonNullable<Curator["avatarSource"]> => Boolean(v));
  const dates = records.map((r) => r.checkedAt).sort();
  snapshot.coverage = snapshot.coverage.filter(
    (c) => c.source !== "Profile avatars",
  );
  snapshot.coverage.push({
    source: "Profile avatars",
    state:
      records.length !== snapshot.curators.length ||
      records.some((c) =>
        ["unavailable", "ambiguous", "unresolved"].includes(c.status),
      )
        ? "partial"
        : "complete",
    detail: `${records.length} avatar records checked; latest check ${dates.at(-1) ?? "unknown"}. ${records.filter((c) => c.status === "available").length} current images cached; ${records.filter((c) => c.status === "none").length} profiles have no avatar relation. Unresolved identities and image download failures are separate states.`,
  });
}
export async function refreshAvatars(
  snapshot: Snapshot,
  options: {
    force?: boolean;
    retryFailed?: boolean;
    isolateAssets?: boolean;
    onBatch?: (rows: AvatarProfile[]) => Promise<void>;
    onProgress?: (done: number, total: number) => void;
  } = {},
) {
  const at = new Date().toISOString();
  const due = snapshot.curators.filter((c) =>
    options.retryFailed
      ? c.avatarSource?.status === "unavailable"
      : options.force ||
        !c.avatarSource ||
        c.avatarSource.profileId !== c.profileId ||
        Date.now() - Date.parse(c.avatarSource.checkedAt) > 24 * 3600000,
  );
  if (!due.length) {
    avatarCoverage(snapshot);
    return { checkedAt: at, checked: 0, profiles: 0, errors: [], changes: [] };
  }
  const ids = [
    ...new Set(
      due.map((c) => c.profileId).filter((id): id is string => Boolean(id)),
    ),
  ];
  const result = await fetchAvatarProfiles(ids, options.onBatch);
  const selections = due.map((c) => ({
    c,
    selection: selectGeoAvatar(
      c,
      c.profileId ? result.profiles.get(c.profileId) : undefined,
    ),
  }));
  const urls = [
    ...new Set(
      selections
        .map((s) => s.selection.url)
        .filter((url): url is string => Boolean(url)),
    ),
  ];
  const cached = new Map<string, string>();
  let next = 0,
    done = 0;
  if (options.isolateAssets && urls.length) {
    const job = resolve(DATA, "avatar-jobs", randomUUID());
    await mkdir(job, { recursive: true, mode: 0o700 });
    await writeJson(resolve(job, "urls.json"), urls);
    await new Promise<void>((success, failure) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", "scripts/cache-avatar-assets.ts", job],
        { cwd: ROOT, stdio: "inherit" },
      );
      child.once("error", failure);
      child.once("exit", (code, signal) =>
        code === 0
          ? success()
          : failure(
              new Error(`Avatar asset process stopped: ${signal ?? code}`),
            ),
      );
    });
    for (const [uri, path] of Object.entries(
      await readJson<Record<string, string>>(resolve(job, "assets.json"), {}),
    ))
      cached.set(uri, path);
  } else {
    await Promise.all(
      Array.from({ length: Math.min(6, urls.length) }, async () => {
        for (;;) {
          const index = next++;
          if (index >= urls.length) break;
          const url = urls[index];
          try {
            cached.set(url, await cacheGeoAvatar(url));
          } catch {
            /* A gateway failure never means the profile has no avatar. */
          }
          done++;
          options.onProgress?.(done, urls.length);
        }
      }),
    );
  }
  const changes = [];
  for (const { c, selection } of selections) {
    const previous = c.avatar;
    let status = selection.status,
      detail = selection.detail;
    if (status === "available") {
      const asset = cached.get(selection.url!);
      if (asset) c.avatar = asset;
      else {
        status = "unavailable";
        detail =
          "Geo publishes an avatar, but its image could not be downloaded. Existing image retained.";
      }
    } else if (status === "none") c.avatar = "";
    c.avatarSource = {
      status,
      checkedAt: at,
      profileId: c.profileId,
      url: selection.url,
      imageEntityId: selection.imageEntityId,
      detail,
    };
    changes.push({
      curatorId: c.id,
      name: c.name,
      directory: c.directory,
      before: previous,
      after: c.avatar,
      ...c.avatarSource,
    });
  }
  avatarCoverage(snapshot);
  return {
    checkedAt: at,
    checked: due.length,
    profiles: result.profiles.size,
    errors: result.errors,
    changes,
  };
}
