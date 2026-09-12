import { describe, expect, it } from 'vitest';
import {
  detectModelMultimodal,
  formatCapabilityLine,
  normalizeModelName,
  MODELS,
  FAMILIES,
} from './model-capabilities';
import { PROVIDER_PRESETS, providerSupportsVision } from './presets';

describe('normalizeModelName（名称归一化）', () => {
  it('大小写/空白/下划线归一', () => {
    expect(normalizeModelName('  DeepSeek-V4.1-Flash ')).toBe('deepseek-v4.1-flash');
    expect(normalizeModelName('Qwen_VL_Plus')).toBe('qwen-vl-plus');
  });

  it('去组织前缀与 Ollama 标签', () => {
    expect(normalizeModelName('qwen/qwen2.5-vl-72b-instruct')).toBe('qwen2.5-vl-72b-instruct');
    expect(normalizeModelName('qwen2.5vl:7b')).toBe('qwen2.5vl');
    expect(normalizeModelName('llama3.2-vision:latest')).toBe('llama3.2-vision');
  });

  it('去日期后缀（-0809 / -20250801）', () => {
    expect(normalizeModelName('qwen-vl-plus-0809')).toBe('qwen-vl-plus');
    expect(normalizeModelName('qwen3-vl-20250801')).toBe('qwen3-vl');
    // 短数字段不是日期（如 -72b、-8k），保留
    expect(normalizeModelName('moonshot-v1-8k')).toBe('moonshot-v1-8k');
  });

  it('空输入返回空串', () => {
    expect(normalizeModelName('')).toBe('');
    expect(normalizeModelName('   ')).toBe('');
  });
});

describe('detectModelMultimodal（用户指定的关键用例）', () => {
  it('DeepSeek v4.1 Flash → 多模态（exact）', () => {
    const cap = detectModelMultimodal('deepseek-v4.1-flash');
    expect(cap.multimodal).toBe(true);
    expect(cap.match).toBe('exact');
    expect(cap.note).toContain('视觉');
  });

  it('DeepSeek v4.1 族变体（deepseek-v4.1 / deepseek-v4.1-fp8）→ 多模态（family）', () => {
    expect(detectModelMultimodal('deepseek-v4.1').multimodal).toBe(true);
    expect(detectModelMultimodal('deepseek-v4.1-fp8').multimodal).toBe(true);
    // 词边界：deepseek-v4.10 不应命中 v4.1 族
    expect(detectModelMultimodal('deepseek-v4.10').match).not.toBe('family');
  });

  it('智谱 GLM-5.2 → 纯文本（exact，带说明）', () => {
    const cap = detectModelMultimodal('GLM-5.2');
    expect(cap.multimodal).toBe(false);
    expect(cap.note).toContain('glm-4.6v');
  });

  it('旧版 DeepSeek 文本模型仍判定纯文本', () => {
    expect(detectModelMultimodal('deepseek-chat').multimodal).toBe(false);
    expect(detectModelMultimodal('deepseek-reasoner').multimodal).toBe(false);
    expect(detectModelMultimodal('deepseek-r1').multimodal).toBe(false);
  });
});

describe('detectModelMultimodal（族前缀与启发式）', () => {
  it('常见多模态模型族', () => {
    expect(detectModelMultimodal('qwen-vl-plus').multimodal).toBe(true);
    expect(detectModelMultimodal('qwen2.5-vl-72b-instruct').multimodal).toBe(true);
    expect(detectModelMultimodal('glm-4.6v-flash').multimodal).toBe(true);
    expect(detectModelMultimodal('glm-4.1v-thinking-flash').multimodal).toBe(true);
    expect(detectModelMultimodal('gpt-4o-mini').multimodal).toBe(true);
    expect(detectModelMultimodal('claude-sonnet-4-5').multimodal).toBe(true);
    expect(detectModelMultimodal('gemini-2.5-flash').multimodal).toBe(true);
    expect(detectModelMultimodal('llava:13b').multimodal).toBe(true);
    expect(detectModelMultimodal('moonshot-v1-8k-vision-preview').multimodal).toBe(true);
  });

  it('常见纯文本模型族', () => {
    expect(detectModelMultimodal('glm-4.7-flashx-250414').multimodal).toBe(false); // 日期后缀剥离 + 族命中
    expect(detectModelMultimodal('glm-4-long').multimodal).toBe(false);
    expect(detectModelMultimodal('gpt-4').multimodal).toBe(false);
    expect(detectModelMultimodal('gpt-3.5-turbo').multimodal).toBe(false);
    expect(detectModelMultimodal('llama3.2:3b').multimodal).toBe(false);
    expect(detectModelMultimodal('qwen2.5-72b-instruct').multimodal).toBe(false);
  });

  it('前缀词边界防止误吞', () => {
    // qwen2.5vl（无连字符）不命中 qwen2.5 族 → 落启发式 true
    const cap = detectModelMultimodal('qwen2.5vl:7b');
    expect(cap.multimodal).toBe(true);
    expect(cap.match).toBe('heuristic');
    // llama3.2-vision 必须命中更长前缀，而不是 llama3 文本族
    const lv = detectModelMultimodal('llama3.2-vision:11b');
    expect(lv.multimodal).toBe(true);
    expect(lv.match).toBe('family');
    expect(lv.matchedKey).toBe('llama3.2-vision');
  });

  it('启发式：名称含视觉特征词（词边界/数字邻接）', () => {
    expect(detectModelMultimodal('my-vision-model').multimodal).toBe(true);
    expect(detectModelMultimodal('qvq-72b-preview').multimodal).toBe(true); // 族命中，非启发式
    // 子串不误伤：无边界的不触发
    expect(detectModelMultimodal('travel-model-x').multimodal).toBeNull();
  });

  it('未收录模型不猜测（null），交由调用方回落供应商默认', () => {
    const cap = detectModelMultimodal('totally-unknown-model');
    expect(cap.multimodal).toBeNull();
    expect(cap.match).toBe('none');
    expect(detectModelMultimodal('').multimodal).toBeNull();
  });

  it('别名表生效', () => {
    expect(detectModelMultimodal('gpt4o').multimodal).toBe(true);
    expect(detectModelMultimodal('ds4flash').matchedKey).toBe('deepseek-v4.1-flash');
  });
});

describe('formatCapabilityLine（能力判定 → UI 状态行）', () => {
  it('解析字段（visionField=false）：纯文本为常规提示，不含"图片题将失败"', () => {
    const line = formatCapabilityLine('glm-5.2');
    expect(line.level).toBe('warn');
    expect(line.text).toContain('✗ glm-5.2：纯文本模型');
    expect(line.text).not.toContain('图片题将失败');
    expect(line.text).toContain('多模态用 glm-4.6v 系'); // 库内 note 透出
  });

  it('视觉字段（visionField=true）：纯文本给出强提示"图片题将失败"（v1.13.1 回归）', () => {
    const line = formatCapabilityLine('glm-5.2', true);
    expect(line.level).toBe('warn');
    expect(line.text).toContain('✗ glm-5.2：纯文本模型，图片题将失败');
    expect(line.text).toContain('多模态用 glm-4.6v 系');
  });

  it('视觉字段为多模态模型：与解析字段一致的 ✓ 文案，无失败字样', () => {
    const line = formatCapabilityLine('glm-4.6v-flash', true);
    expect(line.level).toBe('ok');
    expect(line.text).toContain('✓ glm-4.6v-flash：多模态模型');
    expect(line.text).not.toContain('图片题将失败');
  });

  it('启发式命中与未收录的文案', () => {
    const heuristic = formatCapabilityLine('qwen2.5vl:7b');
    expect(heuristic.level).toBe('ok');
    expect(heuristic.text).toContain('疑似多模态（名称含视觉特征）');

    const unknown = formatCapabilityLine('totally-unknown-model', true);
    expect(unknown.level).toBe('warn');
    expect(unknown.text).toContain('未收录，无法自动判定');
  });
});

describe('模型库与预设契约（防库表漂移）', () => {
  it('各供应商预设视觉模型必须判定为多模态', () => {
    expect(detectModelMultimodal(PROVIDER_PRESETS.qwen.visionModel).multimodal).toBe(true);
    expect(detectModelMultimodal(PROVIDER_PRESETS.moonshot.visionModel).multimodal).toBe(true);
    expect(detectModelMultimodal(PROVIDER_PRESETS.glm.visionModel).multimodal).toBe(true);
  });

  it('无视觉供应商的预设视觉模型位必须为空串（DeepSeek）', () => {
    expect(providerSupportsVision('deepseek')).toBe(false);
    expect(PROVIDER_PRESETS.deepseek.visionModel).toBe('');
  });

  it('各供应商预设默认解析模型判定与库一致（纯文本）', () => {
    expect(detectModelMultimodal(PROVIDER_PRESETS.qwen.model).multimodal).toBe(false);
    expect(detectModelMultimodal(PROVIDER_PRESETS.deepseek.model).multimodal).toBe(false);
    expect(detectModelMultimodal(PROVIDER_PRESETS.moonshot.model).multimodal).toBe(false);
    expect(detectModelMultimodal(PROVIDER_PRESETS.glm.model).multimodal).toBe(false);
  });

  it('各供应商预设强模型判定为纯文本（视觉链路不升级的既定设计）', () => {
    expect(detectModelMultimodal(PROVIDER_PRESETS.qwen.strongModel).multimodal).toBe(false);
    expect(detectModelMultimodal(PROVIDER_PRESETS.deepseek.strongModel).multimodal).toBe(false);
    expect(detectModelMultimodal(PROVIDER_PRESETS.glm.strongModel).multimodal).toBe(false);
  });

  it('库内 ID 无重复且前缀均为规范化形态', () => {
    const ids = MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of FAMILIES) {
      expect(f.prefix).toBe(normalizeModelName(f.prefix));
    }
  });
});
