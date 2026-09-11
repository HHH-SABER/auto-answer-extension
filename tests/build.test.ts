import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 构建产物断言（防止未来改动 wxt.config.ts 时安全收窄项意外回退）。
 * 需先执行 npm run build；产物缺失时跳过。
 */
const manifestPath = resolve(import.meta.dirname, '../.output/chrome-mv3/manifest.json');
const manifestExists = existsSync(manifestPath);

describe.skipIf(!manifestExists)('构建产物 manifest 安全断言', () => {
  // 注意：describe 回调在收集期即执行，不能在此顶层直接读文件（CI 全新环境无产物）
  let manifest: Record<string, any>;
  beforeAll(() => {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, any>;
  });

  it('内容脚本为运行时注册（F5 平台 opt-in），manifest 无静态 content_scripts', () => {
    // F5 后注入由 chrome.scripting.registerContentScripts 动态管理
    expect(manifest.content_scripts ?? []).toHaveLength(0);
  });

  it('权限：scripting 用于运行时注入，无 tabs/history/cookies/<all_urls>', () => {
    const perms: string[] = manifest.permissions ?? [];
    expect(perms).toContain('scripting'); // F5 运行时注册所需
    expect(perms).not.toContain('tabs');
    expect(perms).not.toContain('history');
    expect(perms).not.toContain('cookies');
    expect(perms).not.toContain('<all_urls>');
    // runtime 注册模式：平台域名由 WXT 并入 host_permissions（仍限定 7 个学习平台）
    const host: string[] = manifest.host_permissions;
    expect(host).toContain('https://dashscope.aliyuncs.com/*');
    expect(host.filter((h) => h !== 'https://dashscope.aliyuncs.com/*')).toHaveLength(7);
    expect(host.every((h) => h.includes('yuketang') || h.includes('rainclassroom') || h.includes('xuetangx') || h.includes('zhihuishu') || h.includes('icourse163') || h.includes('dashscope'))).toBe(true);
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

  it('内容脚本 JS/CSS 产物存在（F5 运行时注册引用）', () => {
    // runtime 注册模式下 CSS 不在 manifest，由 background 注册时引用 css: ['content-scripts/content.css']
    expect(existsSync(resolve(manifestPath, '../content-scripts/content.js'))).toBe(true);
    expect(existsSync(resolve(manifestPath, '../content-scripts/content.css'))).toBe(true);
  });
});
