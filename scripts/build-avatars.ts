import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import sharp from "sharp";

// Local responsive-image derivatives only. Preserve the imported source photos.
// A single worker bounds native decoding memory on development machines.
sharp.concurrency(1);
sharp.cache({ memory: 16, files: 8, items: 32 });
const source = resolve("public/avatars");
const destination = resolve("public/avatars-small");
let written = 0,
  retained = 0,
  sourceBytes = 0,
  thumbnailBytes = 0;
// A source checkout has no downloaded avatar cache. It must still build.
await mkdir(destination, { recursive: true });
const files = await readdir(source, { recursive: true }).catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  },
);
for (const name of files) {
  if (!/\.(png|webp|gif|jpe?g|avif)$/i.test(name)) continue;
  const input = join(source, name),
    info = await stat(input);
  if (!info.isFile()) continue;
  const output = join(destination, `${relative(source, input)}.webp`);
  const previous = await stat(output).catch(() => null);
  sourceBytes += info.size;
  if (previous && previous.mtimeMs >= info.mtimeMs) {
    retained++;
    thumbnailBytes += previous.size;
    continue;
  }
  await mkdir(dirname(output), { recursive: true });
  const result = await sharp(input)
    .rotate()
    .resize({
      width: 192,
      height: 192,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toFile(output);
  written++;
  thumbnailBytes += result.size;
}
await writeFile(
  join(destination, "manifest.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      count: written + retained,
      maximumEdge: 192,
      sourceBytes,
      thumbnailBytes,
    },
    null,
    2,
  ),
);
console.log(
  `Avatar thumbnails: ${written} generated, ${retained} retained; ${(sourceBytes / 1e6).toFixed(1)} MB originals → ${(thumbnailBytes / 1e6).toFixed(1)} MB thumbnails.`,
);
