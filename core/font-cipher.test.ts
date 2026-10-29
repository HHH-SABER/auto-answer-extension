// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { collectFontFaceFamilies, hasEncryptedFont, isEncryptedFontFamily, looksGarbled } from './font-cipher';

describe('isEncryptedFontFamily', () => {
  it('命中雨课堂/学堂在线的加密字体命名', () => {
    expect(isEncryptedFontFamily('xuetangx-com-encrypted-font')).toBe(true);
    expect(isEncryptedFontFamily('"EncryptedFont"')).toBe(true);
  });

  it('命中超星系 cxsecret', () => {
    expect(isEncryptedFontFamily('cxsecret')).toBe(true);
  });

  it('常见系统字体不误判', () => {
    expect(isEncryptedFontFamily('Microsoft YaHei')).toBe(false);
    expect(isEncryptedFontFamily('PingFang SC')).toBe(false);
    expect(isEncryptedFontFamily('')).toBe(false);
  });
});

describe('hasEncryptedFont', () => {
  it('平台加密标记类名直接命中（社区脚本实测结构）', () => {
    const own = document.createElement('div');
    own.className = 'font-cxsecret';
    document.body.appendChild(own);
    expect(hasEncryptedFont(own)).toBe(true);

    // 密文节点在题干容器内部（选项被标记）
    const container = document.createElement('div');
    container.innerHTML = '<span class="xuetangx-com-encrypted-font">乱码</span>';
    document.body.appendChild(container);
    expect(hasEncryptedFont(container)).toBe(true);

    // 容器自身被标记，检测其内部普通子节点
    const child = document.createElement('span');
    container.className = 'xuetangx-com-encrypted-font';
    container.textContent = '';
    container.appendChild(child);
    expect(hasEncryptedFont(child)).toBe(true);
  });

  it('计算样式命中加密字体名即为真', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'xuetangx-com-encrypted-font';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el)).toBe(true);
  });

  it('哈希家族名 + 已在 @font-face 声明 → 判为自定义字体', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'a3f9c2';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el, ['a3f9c2'])).toBe(true);
  });

  it('哈希家族名但未声明 → 不误判', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'a3f9c2';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el, ['otherfont'])).toBe(false);
  });

  it('系统字体不误判', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'Microsoft YaHei';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el, ['microsoft yahei'])).toBe(false);
  });

  it('base64 内联字体 + 非系统字体 → 判为加密字体（雨课堂特征）', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'YuketangFont';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el, [{ family: 'yuketangfont', inline: true, src: '' }])).toBe(true);
  });

  it('内联字体但应用到系统字体族 → 不误判', () => {
    const el = document.createElement('div');
    el.style.fontFamily = 'Microsoft YaHei';
    document.body.appendChild(el);
    expect(hasEncryptedFont(el, [{ family: 'microsoft yahei', inline: true, src: '' }])).toBe(false);
  });

  it('空元素安全返回 false', () => {
    expect(hasEncryptedFont(null)).toBe(false);
  });
});

describe('collectFontFaceFamilies', () => {
  it('无样式表时返回空数组', () => {
    expect(Array.isArray(collectFontFaceFamilies(document))).toBe(true);
  });
});

describe('looksGarbled', () => {
  it('汉字间夹杂孤立 ASCII（字形改码典型特征）', () => {
    expect(looksGarbled('"0.始终拥有坚实基础"是中国共产党优秀特质')).toBe(true);
  });

  it('正常中文句子不误判', () => {
    expect(looksGarbled('中国共产党的宗旨是全心全意为人民服务')).toBe(false);
    expect(looksGarbled('5G 网络比 4G 更快')).toBe(false);
  });
});
