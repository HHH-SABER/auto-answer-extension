import { describe, expect, it } from 'vitest';
import { applyMapping, buildMappingFromGlyphs, extractFontUrl, glyphNameToChar } from './font-decode';

describe('glyphNameToChar', () => {
  it('uniXXXX → 真实字符', () => {
    expect(glyphNameToChar('uni5F3A')).toBe('强');
    expect(glyphNameToChar('uni515A')).toBe('党');
  });

  it('uXXXX 形式也支持', () => {
    expect(glyphNameToChar('u4E00')).toBe('一');
  });

  it('无意义字形名返回 null', () => {
    expect(glyphNameToChar('glyph00012')).toBeNull();
    expect(glyphNameToChar('.notdef')).toBeNull();
    expect(glyphNameToChar('')).toBeNull();
  });

  it('码位非法返回 null', () => {
    expect(glyphNameToChar('uni0000')).toBeNull();
    expect(glyphNameToChar('uni110000')).toBeNull();
  });
});

describe('buildMappingFromGlyphs', () => {
  it('把乱码码位映射到字形名对应的真实字符', () => {
    const mapping = buildMappingFromGlyphs([
      { name: 'uni5F3A', unicodes: [0x4e00] }, // 一 → 强
      { name: 'uni515A', unicodes: [0x4e8c] }, // 二 → 党
      { name: 'glyph00003', unicodes: [0x4e09] }, // 无字形名，跳过
    ]);
    expect(mapping).toEqual({ 一: '强', 二: '党' });
  });

  it('多码位共用字形时全部建立映射', () => {
    const mapping = buildMappingFromGlyphs([{ name: 'uni515A', unicodes: [0x4e00, 0x4e8c] }]);
    expect(mapping['一']).toBe('党');
    expect(mapping['二']).toBe('党');
  });

  it('无字形名时返回空映射', () => {
    expect(buildMappingFromGlyphs([{ name: 'glyph00001', unicodes: [0x4e00] }])).toEqual({});
  });
});

describe('applyMapping', () => {
  const mapping = { 必: '党', 核: '性' };

  it('还原汉字并给出覆盖率', () => {
    const result = applyMapping('必核', mapping);
    expect(result.decoded).toBe('党性');
    expect(result.coverage).toBe(1);
  });

  it('未命中的字保留原样，覆盖率按汉字统计', () => {
    const result = applyMapping('必核道', mapping);
    expect(result.decoded).toBe('党性道');
    expect(result.coverage).toBeCloseTo(2 / 3);
  });

  it('不统计非汉字字符', () => {
    const result = applyMapping('A 必核 1', mapping);
    expect(result.decoded).toBe('A 党性 1');
    expect(result.coverage).toBe(1);
  });

  it('空文本覆盖率为 0', () => {
    expect(applyMapping('', mapping)).toEqual({ decoded: '', coverage: 0 });
  });
});

describe('extractFontUrl', () => {
  it('从 src 中取 url()', () => {
    expect(extractFontUrl("url('https://a.com/f.ttf') format('truetype')")).toBe('https://a.com/f.ttf');
    expect(extractFontUrl('url("data:font/ttf;base64,AAAA")')).toBe('data:font/ttf;base64,AAAA');
  });

  it('无 url 返回 null', () => {
    expect(extractFontUrl("local('Arial')")).toBeNull();
    expect(extractFontUrl('')).toBeNull();
  });
});
