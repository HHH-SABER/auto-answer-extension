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
    // runtime 注册模式：平台域名由 WXT 并入 host_permissions（11 个平台）
    const host: string[] = manifest.host_permissions;
    expect(host).toContain('https://dashscope.aliyuncs.com/*');
    expect(host.filter((h) => h !== 'https://dashscope.aliyuncs.com/*')).toHaveLength(11);
    expect(
      host.every((h) =>
        ['yuketang', 'rainclassroom', 'xuetangx', 'zhihuishu', 'icourse163', 'chaoxing', 'imooc', 'study.163', 'bilibili', 'dashscope'].some(
          (keyword) => h.includes(keyword),
        ),
      ),
    ).toBe(true);
  });

  it('web_accessible_resources 不暴露 popup.js，仅 libs 且限定域名', () => {
    const war = manifest.web_accessible_resources ?? [];
    const resources: string[] = war.flatMap((w: any) => w.resources);
    expect(resources).toEqual(['libs/*']);
    const warMatches: string[] = war.flatMap((w: any) => w.matches);
    expect(warMatches.length).toBeGreaterThanOrEqual(1);
    expect(warMatches.every((m: string) => m.startsWith('*://*.'))).toBe(true);
  });

  it('CSP 未包含通配的 aliyuncs 域名；本地模型端点已放行', () => {
    const csp: string = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).not.toContain('*.aliyuncs.com');
    expect(csp).toContain('https://dashscope.aliyuncs.com');
    // 本地模型接入（Ollama/LM Studio 等任意端口）
    expect(csp).toContain('http://localhost:*');
    expect(csp).toContain('http://127.0.0.1:*');
    // 本地 Agent WebSocket（offscreen 长连接）
    expect(csp).toContain('ws://localhost:*');
    expect(csp).toContain('ws://127.0.0.1:*');
    // 国产 Chromium 内核（夸克等）严格套用 default-src：必须显式放行内联样式，
    // 否则面板/toast/选项高亮的内联样式被拦截（不影响 script-src 安全边界）
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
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

  it('options 页以独立标签打开（夸克等国产 Chromium 内核不支持嵌入式 options）', () => {
    expect(manifest.options_ui?.page).toBe('options.html');
    expect(manifest.options_ui?.open_in_tab).toBe(true);
  });

  it('内容脚本 JS/CSS 产物存在（F5 运行时注册引用）', () => {
    // runtime 注册模式下 CSS 不在 manifest，由 background 注册时引用 css: ['content-scripts/content.css']
    expect(existsSync(resolve(manifestPath, '../content-scripts/content.js'))).toBe(true);
    expect(existsSync(resolve(manifestPath, '../content-scripts/content.css'))).toBe(true);
  });

  it('D3：offscreen OCR 文档产物存在，CSP 合法且放行 tessdata 语言包', () => {
    expect(existsSync(resolve(manifestPath, '../offscreen.html'))).toBe(true);
    const csp: string = manifest.content_security_policy?.extension_pages ?? '';
    // MV3 硬性要求：script-src 不得含任何远程主机（否则整个扩展拒绝加载，v1.16.0 曾踩坑）
    expect(csp).toContain("'wasm-unsafe-eval'"); // Tesseract wasm 编译所需
    expect(csp).toContain('https://tessdata.projectnaptha.com'); // 语言包数据拉取（connect-src）
    expect(csp).not.toContain('cdn.jsdelivr.net');
    expect(csp).not.toMatch(/script-src[^;]*https:\/\//); // script-src 无任何远程源
    // worker/core 本地打包产物随 public/ 复制
    expect(existsSync(resolve(manifestPath, '../libs/tesseract/worker.min.js'))).toBe(true);
    expect(existsSync(resolve(manifestPath, '../libs/tesseract/tesseract-core.wasm.js'))).toBe(true);
  });
});

// ---- C3：Firefox MV2 产物断言（wxt build -b firefox 后存在） ----
const ffManifestPath = resolve(import.meta.dirname, '../.output/firefox-mv2/manifest.json');

describe.skipIf(!existsSync(ffManifestPath))('Firefox MV2 产物断言（C3）', () => {
  let ff: Record<string, any>;
  beforeAll(() => {
    ff = JSON.parse(readFileSync(ffManifestPath, 'utf8')) as Record<string, any>;
  });

  it('MV2 形态：无静态 content_scripts（F5 运行时注册保留）', () => {
    expect(ff.manifest_version).toBe(2);
    expect(ff.content_scripts ?? []).toHaveLength(0);
  });

  it('MV2 无 optional_host_permissions：可选供应商域名并入 permissions（否则跨域 fetch 被 CORS 拦截）', () => {
    const perms: string[] = ff.permissions ?? [];
    for (const p of ['storage', 'activeTab', 'scripting', 'https://dashscope.aliyuncs.com/*']) {
      expect(perms).toContain(p);
    }
    expect(perms).toContain('https://api.deepseek.com/*');
    expect(perms).toContain('https://api.moonshot.cn/*');
    // 学习平台域名也并入 MV2 permissions（WXT 转换行为）
    expect(perms.some((p) => p.includes('yuketang'))).toBe(true);
    expect(perms).not.toContain('<all_urls>');
  });

  it('固定 gecko 扩展 ID（storage.sync 依赖）', () => {
    expect(ff.browser_specific_settings?.gecko?.id).toBeTruthy();
  });

  it('背景为 event page（scripts），CSP 为字符串且无通配 aliyuncs', () => {
    expect(ff.background?.scripts).toBeTruthy();
    const csp: string = ff.content_security_policy ?? '';
    expect(typeof csp).toBe('string');
    expect(csp).not.toContain('*.aliyuncs.com');
  });
});
