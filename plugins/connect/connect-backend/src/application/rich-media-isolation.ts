// Rich-media attachment extraction and untrusted DataRef isolation for ticket bodies and comments (SF-9 T005, D-5, R-connect-009.S1, TC-EXT-001).
import { createHash } from 'node:crypto';
import type { DataRefService } from '@fasrun/backend-plugin-api';
import type {
  IntegrationProvider,
  MediaAttachmentDataRef,
  MediaAttachmentInput,
  RichMediaKind,
} from '@fasrun/plugin-connect-common';

export const MEDIA_ATTACHMENT_DATA_REF_KIND = 'media_attachment' as const;

const IMAGE_EXTENSION_MAP: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

const VIDEO_EXTENSION_MAP: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  m4v: 'video/x-m4v',
};

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_MEDIA_TAG_RE = /<(img|video|source)\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
const RAW_MEDIA_URL_RE =
  /https?:\/\/[^\s"'<>()]+?\.(?:png|jpe?g|gif|webp|svg|bmp|avif|mp4|mov|webm|mkv|avi|m4v)(?:\?[^\s"'<>()]*)?(?:#[^\s"'<>()]*)?/gi;
const DATA_URI_MEDIA_RE = /data:(image|video)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi;

export interface ExtractedInlineMedia {
  readonly mediaKind: RichMediaKind;
  readonly mimeType: string;
  readonly sourceUrl?: string | undefined;
  readonly rawContent?: string | undefined;
  readonly filename?: string | undefined;
  readonly altText?: string | undefined;
}

export interface RichMediaExtractionResult {
  /** Text with inline rich-media URLs/tags/data-URIs replaced by non-executable reference placeholders. */
  readonly sanitizedText: string;
  readonly attachments: readonly ExtractedInlineMedia[];
}

function classifyMediaUrl(
  url: string,
): { readonly mediaKind: RichMediaKind; readonly mimeType: string; readonly filename?: string } | undefined {
  const dataMatch = /^data:(image|video)\/([a-z0-9.+-]+);base64,/i.exec(url);
  if (dataMatch) {
    const kind = dataMatch[1]!.toLowerCase() === 'video' ? 'video' : 'image';
    return { mediaKind: kind, mimeType: `${kind}/${dataMatch[2]!.toLowerCase()}` };
  }

  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    pathname = url.split(/[?#]/)[0] ?? url;
  }
  const filename = pathname.split('/').filter(Boolean).pop();
  const extMatch = /\.([a-z0-9]+)$/i.exec(pathname);
  if (!extMatch) return undefined;
  const ext = extMatch[1]!.toLowerCase();
  if (ext in IMAGE_EXTENSION_MAP) {
    return {
      mediaKind: 'image',
      mimeType: IMAGE_EXTENSION_MAP[ext]!,
      ...(filename ? { filename } : {}),
    };
  }
  if (ext in VIDEO_EXTENSION_MAP) {
    return {
      mediaKind: 'video',
      mimeType: VIDEO_EXTENSION_MAP[ext]!,
      ...(filename ? { filename } : {}),
    };
  }
  return undefined;
}

/**
 * Extracts inline images and videos (Markdown `![alt](url)`, HTML `<img>/<video>/<source>`, raw media URLs, and base64 data URIs)
 * from untrusted external ticket/comment text and strips raw media payloads into neutral placeholders.
 */
export function extractRichMediaFromText(text: string): RichMediaExtractionResult {
  const attachments: ExtractedInlineMedia[] = [];
  const seenKeys = new Map<string, number>();

  const recordAttachment = (item: ExtractedInlineMedia): string => {
    const dedupKey = item.sourceUrl ?? item.rawContent ?? `${item.mediaKind}:${String(attachments.length)}`;
    const existingIdx = seenKeys.get(dedupKey);
    if (existingIdx !== undefined) {
      return `[media_attachment:${String(existingIdx + 1)}]`;
    }
    const idx = attachments.length;
    attachments.push(item);
    seenKeys.set(dedupKey, idx);
    return `[media_attachment:${String(idx + 1)}]`;
  };

  let sanitized = text.replace(MARKDOWN_IMAGE_RE, (_full, alt: string, rawUrl: string) => {
    const classified = classifyMediaUrl(rawUrl) ?? { mediaKind: 'image' as const, mimeType: 'image/unknown' };
    const isDataUri = rawUrl.startsWith('data:');
    return recordAttachment({
      mediaKind: classified.mediaKind,
      mimeType: classified.mimeType,
      ...(isDataUri ? { rawContent: rawUrl } : { sourceUrl: rawUrl }),
      ...(classified.filename ? { filename: classified.filename } : {}),
      ...(alt.trim() ? { altText: alt.trim() } : {}),
    });
  });

  sanitized = sanitized.replace(HTML_MEDIA_TAG_RE, (_full, tag: string, rawUrl: string) => {
    const tagLower = tag.toLowerCase();
    const classified =
      classifyMediaUrl(rawUrl) ??
      (tagLower === 'video' || tagLower === 'source'
        ? { mediaKind: 'video' as const, mimeType: 'video/mp4' }
        : { mediaKind: 'image' as const, mimeType: 'image/png' });
    const isDataUri = rawUrl.startsWith('data:');
    return recordAttachment({
      mediaKind: classified.mediaKind,
      mimeType: classified.mimeType,
      ...(isDataUri ? { rawContent: rawUrl } : { sourceUrl: rawUrl }),
      ...(classified.filename ? { filename: classified.filename } : {}),
    });
  });

  sanitized = sanitized.replace(DATA_URI_MEDIA_RE, (dataUri) => {
    const classified = classifyMediaUrl(dataUri) ?? { mediaKind: 'image' as const, mimeType: 'image/png' };
    return recordAttachment({
      mediaKind: classified.mediaKind,
      mimeType: classified.mimeType,
      rawContent: dataUri,
    });
  });

  sanitized = sanitized.replace(RAW_MEDIA_URL_RE, (url) => {
    const classified = classifyMediaUrl(url);
    if (!classified) return url;
    return recordAttachment({
      mediaKind: classified.mediaKind,
      mimeType: classified.mimeType,
      sourceUrl: url,
      ...(classified.filename ? { filename: classified.filename } : {}),
    });
  });

  return { sanitizedText: sanitized, attachments };
}

/**
 * Persists all inline & explicit rich-media attachments into object storage as immutable `media_attachment` DataRefs
 * tagged with SHA-256 content hash and `trust = 'untrusted'`, completely isolated from planner context (R-connect-009.S1).
 */
export async function persistRichMediaAttachments(input: {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly eventType: string;
  readonly text: string;
  readonly explicitAttachments?: readonly MediaAttachmentInput[] | undefined;
  readonly dataRefService: DataRefService;
  readonly createdBy: string;
}): Promise<{
  readonly sanitizedText: string;
  readonly mediaAttachmentRefs: readonly MediaAttachmentDataRef[];
}> {
  if (!input.dataRefService.write) {
    return { sanitizedText: input.text, mediaAttachmentRefs: [] };
  }

  const extracted = extractRichMediaFromText(input.text);
  const combined: ExtractedInlineMedia[] = [...extracted.attachments];
  const seenUrls = new Set(combined.map((a) => a.sourceUrl).filter((u): u is string => Boolean(u)));

  for (const exp of input.explicitAttachments ?? []) {
    if (exp.sourceUrl && seenUrls.has(exp.sourceUrl)) continue;
    if (exp.sourceUrl) seenUrls.add(exp.sourceUrl);
    const inferred = exp.sourceUrl ? classifyMediaUrl(exp.sourceUrl) : undefined;
    combined.push({
      mediaKind: exp.mediaKind,
      mimeType: exp.mimeType ?? inferred?.mimeType ?? (exp.mediaKind === 'video' ? 'video/mp4' : 'image/png'),
      ...(exp.sourceUrl ? { sourceUrl: exp.sourceUrl } : {}),
      ...(exp.rawContent ? { rawContent: exp.rawContent } : {}),
      ...(exp.filename ? { filename: exp.filename } : inferred?.filename ? { filename: inferred.filename } : {}),
      ...(exp.altText ? { altText: exp.altText } : {}),
    });
  }

  const mediaAttachmentRefs: MediaAttachmentDataRef[] = [];
  for (const item of combined) {
    const serializedPayload = JSON.stringify({
      mediaKind: item.mediaKind,
      mimeType: item.mimeType,
      ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
      ...(item.filename ? { filename: item.filename } : {}),
      ...(item.altText ? { altText: item.altText } : {}),
      ...(item.rawContent ? { rawContent: item.rawContent } : {}),
    });
    const sha256 = createHash('sha256').update(serializedPayload, 'utf8').digest('hex');

    const stored = await input.dataRefService.write({
      orgId: input.orgId,
      plugin: 'connect',
      kind: MEDIA_ATTACHMENT_DATA_REF_KIND,
      content: serializedPayload,
      labels: {
        trust: 'untrusted',
        source: `${input.provider}:media_attachment:${input.eventType}`,
        excluded: false,
        tags: {
          mediaKind: item.mediaKind,
          mimeType: item.mimeType,
          sha256,
        },
      },
      createdBy: input.createdBy,
    });

    mediaAttachmentRefs.push({
      dataRef: stored.ref,
      kind: MEDIA_ATTACHMENT_DATA_REF_KIND,
      trust: 'untrusted',
      mediaKind: item.mediaKind,
      mimeType: item.mimeType,
      sha256,
      ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
      ...(item.filename ? { filename: item.filename } : {}),
      ...(item.altText ? { altText: item.altText } : {}),
    });
  }

  return {
    sanitizedText: extracted.sanitizedText,
    mediaAttachmentRefs,
  };
}
