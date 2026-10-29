import { setLocaleOverride } from '../core/i18n';

// 每个测试文件加载前执行一次：固定默认语言为中文。
// 背景：core 文案已接入 i18n，getLocale() 在无 override 时读取 navigator.language；
// Node 25 的 navigator.language 跟随系统（本地 zh-CN、CI ubuntu en-US），
// 若不在测试侧固定，中文断言会随运行环境漂移。
setLocaleOverride('zh');
