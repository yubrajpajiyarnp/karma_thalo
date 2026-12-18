import "server-only";
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// S3-compatible storage (RustFS in dev, any S3 in prod). See DECISIONS #14, #15.
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? "", secretAccessKey: process.env.S3_SECRET_KEY ?? "" },
});
const Bucket = process.env.S3_BUCKET ?? "karma-thalo";

let bucketReady: Promise<void> | null = null;
function ensureBucket() {
  bucketReady ??= s3
    .send(new HeadBucketCommand({ Bucket }))
    .then(() => undefined)
    .catch(async () => {
      await s3.send(new CreateBucketCommand({ Bucket }));
    });
  return bucketReady;
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export async function putObject(key: string, body: Buffer | Uint8Array, contentType: string) {
  await ensureBucket();
  await s3.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
}

export async function getObject(key: string) {
  await ensureBucket();
  const res = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
  return { body: res.Body!.transformToWebStream(), contentType: res.ContentType ?? "application/octet-stream" };
}

/** Keys are always namespaced by workspace: ws/<workspaceId>/... */
export function wsKey(workspaceId: string, ...parts: string[]) {
  return ["ws", workspaceId, ...parts].join("/");
}
