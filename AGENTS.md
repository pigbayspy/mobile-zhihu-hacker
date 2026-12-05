# AGENTS.md — AI 编码指导

本文件面向后继迭代本项目的 AI agent / 人类协作者，读完再动手。

## 项目概述

知乎移动网页版功能增强 Edge 浏览器扩展（Manifest V3）。

知乎移动网页版在前端代码中人为限制了部分功能（推荐流加载截断、App 诱导弹窗、假搜索框、隐藏评论入口等），本扩展通过 `content_scripts` 向页面 **MAIN world** 注入单个 IIFE 脚本解除这些限制。

- 零浏览器权限：不申请任何 API 权限
- 零网络请求：扩展自身不发起任何请求，不收集任何数据
- 只在移动端 UA 下生效（`src/core/guard.ts` 判断）

## 构建与验证流程

```bash
npm run lint    # eslint，必须 0 错误
npm run build   # tsc --noEmit 严格类型检查 + Vite 构建到 dist/
npm run zip     # 打包 release/zhihu-mobile-web-enhancer-x.y.z.zip
```

**改动后的验证顺序：lint → build → 浏览器实测 → 才允许提 commit。**

浏览器实测注意：Edge 对 unpacked 扩展的 content script 有缓存，**改动 dist 后必须在 `edge://extensions` 点扩展的「重新加载」，仅刷新页面吃不到新构建**。页面端可通过 `window.__zhihuEnhancerBuildTime`（构建时间戳）确认浏览器实际加载的是哪次构建；`window.__zhihuEnhancerLastError` 暴露最近一次功能启动失败信息。

## 架构约定

```
src/
  inject.ts            入口：注入守卫（防重复 + UA 判断）+ 功能注册
  core/
    feature.ts         Feature 接口（name / matches(url) / init()）
    registry.ts        功能注册表，单功能抛错不影响其他功能
    guard.ts           注入守卫（移动端 UA 判断）
    dom.ts             injectStyle / waitFor 等 DOM 工具
  features/
    <feature-name>/    每功能一个目录，实现 Feature 接口
```

**新功能**：在 `src/features/` 下新建目录实现 Feature 接口，在 `inject.ts` 注册一行。

**构建硬约束**：注入脚本必须是无 import/export 残留的 IIFE 单文件（MAIN world 注入），使用 Vite library 模式（`formats: ["iife"]`），不要改成 ES module 输出。

## 编码红线

1. **禁止依赖知乎构建哈希类名**（如 `css-1eex67l`）。定位只用语义特征：元素文本、链接 href、state 键名、语义类名（如 `ContentItem-actions`）。哈希类名每次知乎构建都会变。
2. **静默降级**：知乎改版导致功能失效时，仅表现为功能不生效，不得影响页面正常使用（不抛未捕获异常、不破坏原始交互）。
3. **DOM 注入必须幂等且自愈**：知乎是 React 应用，重渲染会把注入的节点从 DOM 抹掉。防重复的标记要挂在注入的节点自身上（如 `data-zhe-comment-btn`），每次扫描以节点真实存在为准，被抹掉会自动补回。不要把标记打在容器上——容器还在、子节点没了的场景会漏。
4. **不要依赖短超时轮询等待 feed**：`waitFor` 默认只有 10 秒窗口，feed 加载慢时会静默失效。处理动态内容用 MutationObserver 兜底（`document_idle` 时 `document.body` 已存在，可直接挂）。
5. **eslint 风格**：所有 `if` 必须带花括号；提交前 lint 必须 0 错误。
6. **操作 React 状态**：需要改页面组件状态时，通过 DOM 元素上的 `__reactFiber$*` 键拿到 fiber，向上遍历找 class 组件实例调 `setState`（参考 `features/comment-inline`）。必须运行在 MAIN world 才能访问 fiber。

## 协作规则

1. **先出方案再动手**：任何代码修改前先输出方案给用户 review，用户明确同意后才改。
2. **commit 前必须用户明确确认**；默认不 push，用户要求才 push。
3. **版本号规则**：功能新增 bump minor，修复 bump patch；使用 `npm version minor|patch`（会同步 package-lock.json，不要只改 package.json）；zip 产物文件名自动带版本号后缀。
