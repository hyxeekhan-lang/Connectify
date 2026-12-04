import "server-only";

import { v2 as cloudinary } from "cloudinary";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_FORMATS = new Set([
  "avif", "gif", "jpg", "jpeg", "png", "webp",
  "mp4", "mov", "webm",
  "pdf", "doc", "docx", "odt", "rtf", "txt", "xls", "xlsx", "ppt", "pptx",
  "mp3", "m4a", "ogg", "wav"
]);
const FORMAT_MIME_TYPES: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  txt: "text/plain",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav"
};
const MIME_FORMATS: Record<string, string> = {
  "image/avif": "avif",
  "image/gif": "gif",
  "image/jpeg": "jpg,jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/rtf": "rtf",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.ms-excel": "xls",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "webm"
};

export type UploadedAssetInput = {
  publicId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

function getCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  return { cloudName, apiKey, apiSecret };
}

export function signUpload(userId: string, mimeType: string, sizeBytes: number) {
  const acceptedMime = /^(image\/(avif|gif|jpeg|png|webp)|video\/(mp4|quicktime|webm)|application\/(pdf|msword|rtf|vnd\.ms-(excel|powerpoint)|vnd\.oasis\.opendocument\.text|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation))|text\/plain|audio\/(mpeg|mp4|ogg|wav|webm))$/;
  if (!acceptedMime.test(mimeType)) throw new Error("FILE_TYPE_NOT_ALLOWED");
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_BYTES) {
    throw new Error("FILE_SIZE_NOT_ALLOWED");
  }

  const { cloudName, apiKey, apiSecret } = getCloudinary();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `connectify/${userId}`;
  const assetId = crypto.randomUUID();
  const publicId = `${folder}/${assetId}`;
  const params = {
    allowed_formats: MIME_FORMATS[mimeType],
    context: `owner_id=${userId}`,
    folder,
    public_id: assetId,
    timestamp,
    type: "authenticated"
  };
  const signature = cloudinary.utils.api_sign_request(params, apiSecret);
  return {
    cloudName,
    apiKey,
    timestamp,
    folder,
    allowedFormats: params.allowed_formats,
    publicId,
    type: "authenticated",
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`
  };
}

export async function verifyUploadedAsset(userId: string, input: UploadedAssetInput) {
  getCloudinary();
  const expectedPrefix = `connectify/${userId}/`;
  if (!input.publicId.startsWith(expectedPrefix) || input.publicId.length > 255) {
    throw new Error("UPLOAD_OWNERSHIP_INVALID");
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > MAX_FILE_BYTES) {
    throw new Error("FILE_SIZE_NOT_ALLOWED");
  }
  const requestedExtension = input.fileName.split(".").pop()?.toLowerCase() || "";
  if (!ALLOWED_FORMATS.has(requestedExtension)) throw new Error("FILE_TYPE_NOT_ALLOWED");

  const expectedResourceType = input.mimeType.startsWith("image/")
    ? "image"
    : input.mimeType.startsWith("video/") || input.mimeType.startsWith("audio/")
      ? "video"
      : "raw";
  const resource = await cloudinary.api.resource(input.publicId, {
    resource_type: expectedResourceType,
    type: "authenticated",
    context: true
  });
  const ownerId = resource.context?.custom?.owner_id;
  const format = String(resource.format || "").toLowerCase();
  const resourceType = String(resource.resource_type || "");
  const bytes = Number(resource.bytes || 0);
  if (ownerId !== userId || !ALLOWED_FORMATS.has(format) || resourceType !== expectedResourceType) {
    throw new Error("UPLOAD_OWNERSHIP_INVALID");
  }
  const allowedExtensions = input.mimeType === "image/jpeg" ? ["jpg", "jpeg"] :
    (MIME_FORMATS[input.mimeType] || "").split(",");
  const actualMimeType =
    (format === "webm" && input.mimeType === "audio/webm") ||
    (format === "mp4" && input.mimeType === "audio/mp4")
      ? input.mimeType
      : FORMAT_MIME_TYPES[format];
  if (!allowedExtensions.includes(requestedExtension) || actualMimeType !== input.mimeType) {
    throw new Error("FILE_TYPE_NOT_ALLOWED");
  }
  if (bytes < 1 || bytes > MAX_FILE_BYTES || bytes !== input.sizeBytes) {
    throw new Error("FILE_SIZE_NOT_ALLOWED");
  }
  const cleanName = input.fileName.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 255);
  return {
    storageKey: input.publicId,
    resourceType,
    format,
    fileName: cleanName,
    mimeType: input.mimeType.slice(0, 127),
    sizeBytes: bytes
  };
}

export function getPrivateDownloadUrl(
  publicId: string,
  resourceType: string,
  format: string,
  mimeType: string,
  attachment = !mimeType.startsWith("image/")
): string {
  getCloudinary();
  return cloudinary.utils.private_download_url(publicId, format, {
    attachment,
    expires_at: Math.floor(Date.now() / 1000) + 5 * 60,
    resource_type: resourceType,
    type: "authenticated"
  });
}

export async function getPrivateStatusMediaUrl(
  publicId: string,
  ownerId: string,
  kind: "image" | "video"
): Promise<string> {
  getCloudinary();
  if (!publicId.startsWith(`connectify/${ownerId}/`) || publicId.length > 255) {
    throw new Error("UPLOAD_OWNERSHIP_INVALID");
  }
  const resource = await cloudinary.api.resource(publicId, {
    resource_type: kind,
    type: "authenticated",
    context: true
  });
  const format = String(resource.format || "").toLowerCase();
  const allowedFormats = kind === "image"
    ? new Set(["avif", "gif", "jpg", "jpeg", "png", "webp"])
    : new Set(["mp4", "mov", "webm"]);
  if (
    resource.context?.custom?.owner_id !== ownerId ||
    resource.resource_type !== kind ||
    !allowedFormats.has(format)
  ) {
    throw new Error("UPLOAD_OWNERSHIP_INVALID");
  }
  return getPrivateDownloadUrl(
    publicId,
    kind,
    format,
    kind === "image" ? `image/${format}` : `video/${format}`,
    false
  );
}
