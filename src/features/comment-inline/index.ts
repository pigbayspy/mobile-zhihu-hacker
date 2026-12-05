import type { Feature } from "../../core/feature";

/**
 * 功能：内嵌评论（回答卡注入评论按钮 + 文章卡评论按钮拦截）
 *
 * 机制：知乎移动网页端的卡片组件（文章/回答通用）是 class 组件，
 * state 里自带 commentsShown 开关，内嵌评论面板代码完整挂载；
 * 但移动版做了两层限制：
 * - 回答卡：操作栏不渲染评论按钮（纯前端渲染决策）
 * - 文章卡：渲染了评论按钮，但点击处理器被全局导流开关 shouldOia
 *   劫持为拉 App（handleCommentsShown 中的 if (shouldOia) 分支）
 *
 * 方案（全程零跳转）：
 * - 回答卡：向操作栏注入「评论 N」按钮（N 从 fiber 的 commentCount 读取），
 *   点击时通过 React fiber 拿到卡片组件实例，直接 setState 切换 commentsShown；
 * - 文章卡：捕获阶段拦截原生评论按钮点击，阻断 OIA 拉 App，
 *   同样走 fiber setState 切换；
 * - 评论面板互斥：展开一个之前先收起已展开的（fixed 面板会叠层）。
 *
 * 定位全部基于语义（链接 href / 按钮文本 / state 键名），不依赖构建哈希类名。
 */

/** 注入按钮的标识（挂在按钮自身上，React 重渲染抹掉后可据此重新注入） */
const BTN_ATTR = "data-zhe-comment-btn";
/** 从卡片元素向上遍历 fiber 的最大跳数 */
const MAX_FIBER_HOPS = 30;

interface CardComponentLike {
  setState: (state: Record<string, unknown>) => void;
  state: Record<string, unknown>;
}

interface FiberLike {
  memoizedProps?: Record<string, unknown> | null;
  stateNode?: CardComponentLike | object | null;
  return?: FiberLike | null;
}

/** 取 DOM 元素上的 React fiber（必须运行在 MAIN world） */
function getFiber(el: Element): FiberLike | null {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  if (!key) {
    return null;
  }
  return (el as unknown as Record<string, FiberLike>)[key];
}

function isCardComponent(v: unknown): v is CardComponentLike {
  const c = v as CardComponentLike;
  return (
    !!c &&
    typeof c.setState === "function" &&
    !!c.state &&
    "commentsShown" in c.state
  );
}

/** 从卡片元素找到带 commentsShown state 的 class 组件实例 */
function findCardComponent(card: Element): CardComponentLike | null {
  let fiber = getFiber(card);
  let hops = 0;
  while (fiber && hops < MAX_FIBER_HOPS) {
    if (isCardComponent(fiber.stateNode)) {
      return fiber.stateNode;
    }
    fiber = fiber.return ?? null;
    hops++;
  }
  return null;
}

/** 从卡片 fiber 中读取 commentCount（answer/article 数据对象上都有） */
function findCommentCount(card: Element): number | null {
  let fiber = getFiber(card);
  let hops = 0;
  while (fiber && hops < MAX_FIBER_HOPS) {
    const props = fiber.memoizedProps;
    if (props) {
      const target = props.answer ?? props.article;
      if (
        target &&
        typeof (target as Record<string, unknown>).commentCount === "number"
      ) {
        return (target as Record<string, unknown>).commentCount as number;
      }
    }
    fiber = fiber.return ?? null;
    hops++;
  }
  return null;
}

/** 收起除 except 外所有卡片的评论面板 */
function closeAllExcept(except: Element): void {
  document.querySelectorAll(".ContentItem").forEach((card) => {
    if (card === except) {
      return;
    }
    const component = findCardComponent(card);
    if (component && component.state.commentsShown) {
      component.setState({ commentsShown: false });
    }
  });
}

/** 切换卡片评论面板的展开/收起；展开前收起其他卡片 */
function toggleComments(card: Element): void {
  const component = findCardComponent(card);
  if (!component) {
    return;
  }
  const willOpen = !component.state.commentsShown;
  if (willOpen) {
    closeAllExcept(card);
  }
  component.setState({ commentsShown: willOpen });
}

/** 判断元素是否为操作栏中的评论按钮（含「收起评论」状态） */
function isCommentButton(el: Element): el is HTMLButtonElement {
  const btn = el.closest("button");
  return !!btn && (btn.textContent || "").includes("评论");
}

/** 向回答卡操作栏注入评论按钮（幂等且自愈：按钮被 React 重渲染抹掉后会重新注入） */
function injectCommentButton(card: Element): void {
  const actions = card.querySelector(".ContentItem-actions");
  if (!actions) {
    return;
  }
  if (actions.querySelector(`button[${BTN_ATTR}]`)) {
    return;
  }
  // 已有评论按钮（文章卡）的不注入，走点击拦截
  const buttons = [...actions.querySelectorAll("button")];
  if (buttons.some((b) => (b.textContent || "").includes("评论"))) {
    return;
  }
  // 样式直接复刻同操作栏的相邻按钮，保证视觉一致
  const template = buttons[buttons.length - 1];
  if (!template) {
    return;
  }
  const count = findCommentCount(card);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute(BTN_ATTR, "1");
  btn.className = template.className;
  btn.textContent = count !== null ? `评论 ${count}` : "评论";
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    toggleComments(card);
  });
  // 原生操作项外面都包着一层 .ContentItem-action（携带 margin-left: 24px 间距），
  // 注入按钮包上同样的层，避免与左侧点赞按钮贴在一起
  const wrapper = document.createElement("div");
  wrapper.className = "ContentItem-action";
  wrapper.appendChild(btn);
  // 插在「更多」菜单（Popover 包装器，ContentItem-action 为语义类名）的左边；
  // 结构变化时退化为追加到末尾
  const moreWrapper = actions.querySelector(".Popover.ContentItem-action");
  if (moreWrapper && moreWrapper.parentElement === actions) {
    actions.insertBefore(wrapper, moreWrapper);
  } else {
    actions.appendChild(wrapper);
  }
  // 兜底：若知乎样式表未命中该类名，从相邻包装器拷贝计算后的间距
  if (moreWrapper && getComputedStyle(wrapper).marginLeft === "0px") {
    wrapper.style.marginLeft = getComputedStyle(moreWrapper).marginLeft;
  }
}

/** 处理 feed 中所有回答卡（幂等） */
function processCards(): void {
  document.querySelectorAll(".ContentItem").forEach((card) => {
    if (card.querySelector('a[href*="/answer/"]')) {
      injectCommentButton(card);
    }
  });
}

export const commentInline: Feature = {
  name: "内嵌评论",

  matches(url) {
    return url.hostname === "www.zhihu.com" && url.pathname === "/";
  },

  init() {
    // 文章卡原生评论按钮：捕获拦截 OIA 拉 App，改为内嵌展开
    document.addEventListener(
      "click",
      (ev) => {
        const target = ev.target;
        if (!(target instanceof Element)) {
          return;
        }
        if (!isCommentButton(target)) {
          return;
        }
        const card = target.closest(".ContentItem");
        if (!card) {
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        toggleComments(card);
      },
      true
    );

    // 回答卡：注入评论按钮。
    // 不走 waitFor 轮询（feed 加载可能超过其超时窗口）；document_idle 时 body
    // 已存在，直接挂 MutationObserver：首屏卡片、无限下滑的新卡片、以及
    // React 重渲染抹掉注入按钮的场景，统一由它兜底（processCards 幂等）。
    processCards();
    let pending = false;
    new MutationObserver(() => {
      if (pending) {
        return;
      }
      pending = true;
      window.setTimeout(() => {
        pending = false;
        processCards();
      }, 500);
    }).observe(document.body, { childList: true, subtree: true });
  },
};
