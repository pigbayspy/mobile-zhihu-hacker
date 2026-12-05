import { registerFeature, startFeatures } from "./core/registry";
import { shouldInject } from "./core/guard";
import { infiniteFeed } from "./features/infinite-feed";
import { blockAppPrompts } from "./features/block-app-prompts";
import { searchEntry } from "./features/search-entry";
import { commentInline } from "./features/comment-inline";

// 防止重复注入（如扩展更新后页面未刷新）
declare global {
  interface Window {
    __zhihuEnhancerLoaded?: boolean;
    /** 构建标记：与 package.json 版本一致，用于排查浏览器端加载的是否为最新构建 */
    __zhihuEnhancerBuild?: string;
    /** 构建时间戳：同一版本内多次构建时用于区分浏览器端实际加载的构建 */
    __zhihuEnhancerBuildTime?: string;
  }
}

// 构建时间戳占位符，由 vite.config.ts 的 define 在构建时替换
declare const __BUILD_TIME__: string;

if (!window.__zhihuEnhancerLoaded && shouldInject()) {
  window.__zhihuEnhancerLoaded = true;
  window.__zhihuEnhancerBuild = "1.3.0";
  window.__zhihuEnhancerBuildTime = __BUILD_TIME__;

  // ---- 功能注册表 ----
  // 新功能：在 src/features/ 下新建目录实现 Feature 接口，然后在此注册一行
  registerFeature(infiniteFeed);
  registerFeature(blockAppPrompts);
  registerFeature(searchEntry);
  registerFeature(commentInline);

  startFeatures();
}
