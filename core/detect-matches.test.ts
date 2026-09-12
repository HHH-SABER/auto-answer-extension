import { describe, expect, it } from 'vitest';
import { hostnameMatchesLearningPlatform } from './detect';

describe('hostnameMatchesLearningPlatform（R1：精确后缀匹配）', () => {
  it('8 个学习平台主域与业务子域命中', () => {
    expect(hostnameMatchesLearningPlatform('yuketang.cn')).toBe(true);
    expect(hostnameMatchesLearningPlatform('www.yuketang.com')).toBe(true);
    expect(hostnameMatchesLearningPlatform('learn.rainclassroom.cn')).toBe(true);
    expect(hostnameMatchesLearningPlatform('www.xuetangx.com')).toBe(true);
    expect(hostnameMatchesLearningPlatform('www.zhihuishu.com')).toBe(true);
    expect(hostnameMatchesLearningPlatform('www.icourse163.org')).toBe(true);
    expect(hostnameMatchesLearningPlatform('mooc1.chaoxing.com')).toBe(true);
  });

  it('相似子域前缀不误命中（旧 url.includes 缺陷回归）', () => {
    expect(hostnameMatchesLearningPlatform('notyuketang.cn')).toBe(false);
    expect(hostnameMatchesLearningPlatform('yuketang.cn.evil.com')).toBe(false);
    expect(hostnameMatchesLearningPlatform('xuetangx.com.evil.io')).toBe(false);
    expect(hostnameMatchesLearningPlatform('chaoxing.com.attacker.dev')).toBe(false);
  });

  it('不相关域名与空输入不命中', () => {
    expect(hostnameMatchesLearningPlatform('example.com')).toBe(false);
    expect(hostnameMatchesLearningPlatform('')).toBe(false);
    expect(hostnameMatchesLearningPlatform('localhost')).toBe(false);
  });

  it('大小写不敏感', () => {
    expect(hostnameMatchesLearningPlatform('WWW.YUKETANG.CN')).toBe(true);
    expect(hostnameMatchesLearningPlatform('Mooc1.Chaoxing.Com')).toBe(true);
  });
});