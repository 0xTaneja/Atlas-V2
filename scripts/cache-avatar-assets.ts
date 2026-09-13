import { resolve } from "node:path";
import { DATA, readJson, writeJson } from "../server/files";
import { cacheGeoAvatar } from "../server/avatars";

const job = process.argv[2];
if (!job?.startsWith(resolve(DATA, "avatar-jobs") + "/"))
  throw new Error("Invalid avatar asset job");
const urls = await readJson<string[]>(resolve(job, "urls.json"), []);
const assets: Record<string, string> = {};
let next = 0,
  done = 0;
await Promise.all(
  Array.from({ length: Math.min(4, urls.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= urls.length) break;
      try {
        assets[urls[i]] = await cacheGeoAvatar(urls[i]);
      } catch {
        /* Source failures are recorded separately from avatar absence. */
      }
      done++;
      if (done % 50 === 0 || done === urls.length)
        console.log(`Avatar assets: ${done}/${urls.length}`);
    }
  }),
);
await writeJson(resolve(job, "assets.json"), assets);
