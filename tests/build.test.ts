import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 构建产物断言（防止未来改动 wxt.config.ts 时安全收窄项意外回退）。
 * 需先执行 npm run build；产物缺失时跳过。
 */
const manifestPath = resolve(__dirname, '../.output/chrome-mv3/manifest.json');
const manifestExists = existsSync(manifestPath);

describe.skipIf(!manifestExists)('构建产物 manifest 安全断言', () => {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, any>;

  it('内容脚本仅注入 7 个目标学习平台', () => {
    const matches: string[] = manifest.content_scripts.flatMap((cs: any) => cs.matches);
    expect(matches).toHaveLength(7);
    expect(matches.every((m) => m.includes('*://*.') && m.endsWith('/*'))).toBe(true);
  });

  it('权限最小化（不含 tabs/scripting/<all_urls> 等高权限）', () => {
    const perms: string[] = manifest.permissions ?? [];
    expect(perms).not.toContain('tabs');
    expect(perms).not.toContain('scripting');
    expect(perms).not.toContain('history');
    expect(perms).not.toContain('cookies');
    expect(manifest.host_permissions).toEqual(['https://dashscope.aliyuncs.com/*']);
  });

  it('web_accessible_resources 不暴露 popup.js，仅 libs 且限定域名', () => {
    const war = manifest.web_accessible_resources ?? [];
    const resources: string[] = war.flatMap((w: any) => w.resources);
    expect(resources).toEqual(['libs/*']);
    const warMatches: string[] = war.flatMap((w: any) => w.matches);
    expect(warMatches.length).toBeGreaterThanOrEqual(1);
    expect(warMatches.every((m: string) => m.startsWith('*://*.'))).toBe(true);
  });

  it('CSP 未包含通配的 aliyuncs 域名', () => {
    const csp: string = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).not.toContain('*.aliyuncs.com');
    expect(csp).toContain('https://dashscope.aliyuncs.com');
  });

  it('可选主机权限仅包含已知供应商与本地端点（B1 供应商预设）', () => {
    const optional: string[] = manifest.optional_host_permissions ?? [];
    expect(optional).toContain('https://api.deepseek.com/*');
    expect(optional).toContain('https://api.moonshot.cn/*');
    expect(optional).not.toContain('<all_urls>');
    expect(optional.every((p) => p.startsWith('https://') || p.startsWith('http://localhost') || p.startsWith('http://127.0.0.1'))).toBe(true);
  });

  it('快捷键命令已注册（Alt+A 识别 / Alt+S 开关）', () => {
    const commands = manifest.commands ?? {};
    expect(Object.keys(commands).sort()).toEqual(['toggle-enabled', 'trigger-recognition']);
    expect(commands['trigger-recognition']?.suggested_key?.default).toBe('Alt+A');
    expect(commands['toggle-enabled']?.suggested_key?.default).toBe('Alt+S');
    expect(commands['trigger-recognition']?.description).toBeTruthy();
    expect(commands['toggle-enabled']?.description).toBeTruthy();
  });

  it('内容脚本带注入 CSS（解析框样式）', () => {
    const css: string[] = manifest.content_scripts.flatMap((cs: any) => cs.css ?? []);
    expect(css.length).toBeGreaterThanOrEqual(1);
  });
});
