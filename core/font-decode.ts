/**
 * 字形还原（加密字体解密）。
 *
 * 原理（雨课堂/学堂在线）：平台把思源黑体的 **unicode → 字形** 映射打乱，
 * 但字形本身没变，且字体里保留了原始字形名（`uni5F3A` 这类 post 表名称）。
 * 因此只要解析字体文件，就能把「乱码码位」映射回「真实字符」，准确率接近 100%。
 *
 * 备选路径：字形名缺失时退回截图识别（见 content.ts 的加密字体分支）。
 */
import { parse, type Font } from 'opentype.js';
import { collectFontFaces, type FontFaceInfo } from './font-cipher';

const GLYPH_NAME_RE = /^(?:uni|u)([0-9A-Fa-f]{4,6})$/;

/** 字形名 → 真实字符（`uni5F3A` / `u5F3A` → 强） */
export function glyphNameToChar(name: string): string | null {
  const match = GLYPH_NAME_RE.exec((name ?? '').trim());
  if (!match) return null;
  const codePoint = Number.parseInt(match[1]!, 16);
  if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return null;
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return null;
  }
}

interface GlyphLike {
  name?: string;
  unicode?: number;
  unicodes?: number[];
}

/**
 * 由字体构建「乱码字符 → 真实字符」映射（纯函数，便于单测）。
 */
export function buildMappingFromGlyphs(glyphs: GlyphLike[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const glyph of glyphs) {
    const real = glyphNameToChar(glyph.name ?? '');
    if (!real) continue;
    const codes = glyph.unicodes?.length ? glyph.unicodes : typeof glyph.unicode === 'number' ? [glyph.unicode] : [];
    for (const code of codes) {
      if (!Number.isFinite(code) || code <= 0) continue;
      const garbled = String.fromCodePoint(code);
      if (garbled !== real) mapping[garbled] = real;
    }
  }
  return mapping;
}

/** 应用映射并给出覆盖率（可映射字符 / 待映射字符） */
export function applyMapping(
  text: string,
  mapping: Record<string, string>,
): { decoded: string; coverage: number } {
  const source = String(text ?? '');
  let mapped = 0;
  let total = 0;
  let decoded = '';
  for (const ch of source) {
    if (/[\u4e00-\u9fa5]/.test(ch)) {
      total++;
      const real = mapping[ch];
      if (real) {
        mapped++;
        decoded += real;
      } else {
        decoded += ch;
      }
    } else {
      decoded += ch;
    }
  }
  return { decoded, coverage: total === 0 ? 0 : mapped / total };
}

/** 从 @font-face 的 src 里取第一个 url(...) */
export function extractFontUrl(src: string): string | null {
  const match = /url\((['"]?)(.*?)\1\)/i.exec(src ?? '');
  return match?.[2]?.trim() || null;
}

/** 字体 URL / dataURL → ArrayBuffer */
export async function loadFontBuffer(src: string, baseUrl = location.href): Promise<ArrayBuffer | null> {
  const url = extractFontUrl(src);
  if (!url) return null;

  if (url.startsWith('data:')) {
    const match = /^data:[^;,]*;base64,(.*)$/s.exec(url);
    if (!match) return null;
    const binary = atob(match[1]!);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  const absolute = new URL(url, baseUrl).href;
  const res = await fetch(absolute);
  if (!res.ok) return null;
  return res.arrayBuffer();
}

/** 是否为 woff2（opentype.js 不支持，直接放弃） */
function isWoff2(buffer: ArrayBuffer): boolean {
  const head = new Uint8Array(buffer.slice(0, 4));
  return head[0] === 0x77 && head[1] === 0x4f && head[2] === 0x46 && head[3] === 0x32; // "wOF2"
}

const mappingCache = new Map<string, Record<string, string>>();

/** 由字体文件构建映射（带缓存，按 family 复用） */
export async function loadMappingForFamily(family: string, faces?: FontFaceInfo[]): Promise<Record<string, string> | null> {
  const key = family.toLowerCase();
  if (mappingCache.has(key)) return mappingCache.get(key)!;

  const declared = faces ?? collectFontFaces(document);
  const face = declared.find((f) => f.family === key);
  if (!face?.src) {
    console.warn(`[font-decode] 未找到 family=${family} 的 @font-face（已收集 ${declared.length} 条）`);
    return null;
  }

  // 仅声明 local(...)（系统字体）时无法读取字体文件，属正常情况：静默跳过
  if (!extractFontUrl(face.src)) {
    console.info(`[font-decode] 字体 ${family} 仅声明本地字体，跳过解析`);
    return null;
  }

  const buffer = await loadFontBuffer(face.src);
  if (!buffer) {
    console.warn('[font-decode] 字体文件读取失败:', face.src.slice(0, 80));
    return null;
  }
  const head = new Uint8Array(buffer.slice(0, 4));
  console.info(
    `[font-decode] 字体 ${face.family} 大小 ${(buffer.byteLength / 1024).toFixed(1)}KB，魔数 ${Array.from(head)
      .map((b) => String.fromCharCode(b))
      .join('')}`,
  );
  if (isWoff2(buffer)) {
    console.warn('[font-decode] 字体为 woff2，暂不支持解析（将走截图识别）');
    return null;
  }

  try {
    const font: Font = parse(buffer);
    const glyphs: GlyphLike[] = [];
    for (let i = 0; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i) as unknown as GlyphLike;
      glyphs.push({ name: g.name, unicode: g.unicode, unicodes: g.unicodes });
    }
    const mapping = buildMappingFromGlyphs(glyphs);
    if (Object.keys(mapping).length === 0) return null;
    mappingCache.set(key, mapping);
    console.info(`[font-decode] ${family} 还原映射 ${Object.keys(mapping).length} 条`);
    return mapping;
  } catch (err) {
    console.warn('[font-decode] 字体解析失败:', err);
    return null;
  }
}

/** 页面缓存重置（字体换代时调用） */
export function clearMappingCache(): void {
  mappingCache.clear();
}
