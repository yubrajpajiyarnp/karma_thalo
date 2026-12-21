import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

// File storage. Two drivers, picked by the environment:
//   disk (default)  files under STORAGE_DIR (default ./storage). Right for a single server such as
//                   cPanel: no extra service. Keep the folder outside public_html; files are only
//                   served through /api/files, which checks the workspace.
//   s3              any S3-compatible service (R2, S3, B2…) when S3_ENDPOINT is set.
// Both store under the same keys (ws/<workspaceId>/...), so moving between them is a plain copy.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

type Stored = { body: ReadableStream; contentType: string };

const s3Configured = () => Boolean(process.env.S3_ENDPOINT);

// ---- disk ----
const root = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR || "storage");

/** Resolve a key inside the storage root; refuses anything that would escape it. */
export function diskPath(key: string, base = root()) {
  if (!key || key.includes("\0") || key.split("/").some((p) => p === ".." || p === "." || p === "")) throw new Error("Invalid storage key");
  const full = path.resolve(base, key);
  if (!full.startsWith(base + path.sep)) throw new Error("Invalid storage key");
  return full;
}

async function diskPut(key: string, body: Buffer | Uint8Array, contentType: string) {
  const file = diskPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  await writeFile(`${file}.meta.json`, JSON.stringify({ contentType }));
}

async function diskGet(key: string): Promise<Stored> {
  const file = diskPath(key);
  await stat(file); // throws ENOENT → the route answers 404
  const meta = await readFile(`${file}.meta.json`, "utf8").then((t) => JSON.parse(t) as { contentType?: string }).catch(() => ({}) as { contentType?: string });
  return { body: Readable.toWeb(createReadStream(file)) as ReadableStream, contentType: meta.contentType ?? "application/octet-stream" };
}

// ---- s3 (loaded only when configured) ----
type S3 = typeof import("@aws-sdk/client-s3");
let s3: Promise<{ mod: S3; client: InstanceType<S3["S3Client"]>; ready: Promise<void> }> | null = null;
const Bucket = () => process.env.S3_BUCKET ?? "karma-thalo";

function s3Client() {
  s3 ??= import("@aws-sdk/client-s3").then((mod) => {
    const client = new mod.S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION ?? "us-east-1",
      forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? "", secretAccessKey: process.env.S3_SECRET_KEY ?? "" },
    });
    const ready = client
      .send(new mod.HeadBucketCommand({ Bucket: Bucket() }))
      .then(() => undefined)
      .catch(async () => void (await client.send(new mod.CreateBucketCommand({ Bucket: Bucket() }))));
    return { mod, client, ready };
  });
  return s3;
}

// ---- public API ----
export async function putObject(key: string, body: Buffer | Uint8Array, contentType: string) {
  if (!s3Configured()) return diskPut(key, body, contentType);
  const { mod, client, ready } = await s3Client();
  await ready;
  await client.send(new mod.PutObjectCommand({ Bucket: Bucket(), Key: key, Body: body, ContentType: contentType }));
}

export async function getObject(key: string): Promise<Stored> {
  if (!s3Configured()) return diskGet(key);
  const { mod, client, ready } = await s3Client();
  await ready;
  const res = await client.send(new mod.GetObjectCommand({ Bucket: Bucket(), Key: key }));
  return { body: res.Body!.transformToWebStream(), contentType: res.ContentType ?? "application/octet-stream" };
}

/** Keys are always namespaced by workspace: ws/<workspaceId>/... */
export function wsKey(workspaceId: string, ...parts: string[]) {
  return ["ws", workspaceId, ...parts].join("/");
}
