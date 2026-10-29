import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 版本一致性守护：package.json / CHANGELOG / 构建产物 manifest 必须同版本。
 * 约定：任何改动（含小修）都要升版本并写 CHANGELOG，避免出现「装了新版但看不出是哪个版本」。
 */
const root = process.cwd();

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string };
const changelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8');

function latestChangelogVersion(text: string): string | null {
  const match = /^##\s*\[([0-9]+\.[0-9]+\.[0-9]+)\]/m.exec(text);
  return match?.[1] ?? null;
}

describe('版本一致性', () => {
  it('CHANGELOG 顶部版本 = package.json 版本', () => {
    expect(latestChangelogVersion(changelog)).toBe(pkg.version);
  });

  it('构建产物 manifest 版本 = package.json 版本（未构建时跳过）', () => {
    let manifestVersion: string | null = null;
    try {
      const manifest = JSON.parse(readFileSync(resolve(root, '.output/chrome-mv3/manifest.json'), 'utf8')) as {
        version?: string;
      };
      manifestVersion = manifest.version ?? null;
    } catch {
      manifestVersion = null; // 尚未构建
    }
    if (manifestVersion === null) return;
    expect(manifestVersion).toBe(pkg.version);
  });

  it('版本号符合语义化格式', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
