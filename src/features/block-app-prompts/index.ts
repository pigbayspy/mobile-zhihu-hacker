import type { Feature } from "../../core/feature";
import { injectStyle } from "../../core/dom";

/**
 * 功能：屏蔽知乎 App 诱导组件
 *
 * 知乎移动网页版有三类诱导下载 App 的组件，均为纯 UI 干扰，与数据加载无关：
 * - .OpenInAppButton：悬浮的"App 内打开"按钮
 * - .OiaModal："是否在知乎 App 内阅读全文"模态框（由运行时配置 oia_modal 控制渲染）
 * - 导航栏「打开App」按钮：无稳定类名（构建哈希），按按钮文本语义定位
 *
 * OiaModal 打开时的完整副作用（已实测）：
 * - 渲染兄弟节点 .MobileModal-backdrop（全屏遮罩）拦截点击
 * - 给 body 加内联 overflow:hidden 锁定滚动
 * 因此需要用 :has() 把遮罩和滚动锁一并处理；:has(.OiaModal) 保证
 * 只在目标弹窗存在时生效，不误伤知乎其他共用 MobileModal 的正常弹窗。
 *
 * 「打开App」按钮在滚动时会被 sticky 导航栏重新挂载，
 * 因此用 MutationObserver 持续恢复隐藏（幂等）。
 * 两个类名都是稳定语义类名（非构建哈希），抗更新能力较好。
 */

const HIDE_ATTR = "data-zhe-hidden";

/** 隐藏所有文本为「打开App」的按钮（幂等） */
function hideOpenAppButtons(): void {
  document.querySelectorAll("button").forEach((btn) => {
    if (
      (btn.textContent || "").trim() === "打开App" &&
      !btn.hasAttribute(HIDE_ATTR)
    ) {
      btn.style.display = "none";
      btn.setAttribute(HIDE_ATTR, "1");
    }
  });
}

export const blockAppPrompts: Feature = {
  name: "屏蔽 App 诱导组件",

  matches(url) {
    return url.hostname.endsWith("zhihu.com");
  },

  init() {
    injectStyle(
      ".OpenInAppButton{display:none!important}" +
        // 遮罩与弹窗是兄弟节点，整个 wrapper 一起隐藏
        ".MobileModal-wrapper:has(.OiaModal){display:none!important}" +
        // 仅当 OiaModal 存在时解除 body 滚动锁
        "body:has(.OiaModal){overflow:auto!important}"
    );

    hideOpenAppButtons();

    // sticky 导航栏滚动时挂载新实例，500ms 节流监听并恢复隐藏
    let pending = false;
    new MutationObserver(() => {
      if (pending) {
        return;
      }
      pending = true;
      window.setTimeout(() => {
        pending = false;
        hideOpenAppButtons();
      }, 500);
    }).observe(document.body, { childList: true, subtree: true });
  },
};
