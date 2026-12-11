/**
 * v0.17 行级清单
 *
 * 任务正文按行存储，清单项就是普通的列表行，**正文里不再出现方括号**：
 *
 *     整理周报
 *     - 汇总本周记录
 *     - 补上风险口径
 *     1. 第一步
 *
 * 勾选状态不写在正文里，而是存在条目的 `itemDone` 字段
 * （JSON：{"条目文字": true}），渲染层据此画圆圈、划线变灰。
 * 旧版 `- [ ]` / `1. [x]` 由启动迁移转成上面的干净写法，这里只保留读取兜底。
 * 所有可调参数集中在 CHECKLIST_CONFIG。
 */

export type ListKind = "bullet" | "number";

export const CHECKLIST_CONFIG = {
  /** 无序列表在正文里的前缀 */
  bulletPrefix: "- ",
  /** 有序列表前缀的分隔符（`2` + `. `） */
  numberSuffix: ". ",
  /** 渲染时显示的原点符号 */
  bulletGlyph: "•",
  /** 标题行回车后默认开始的清单类型 */
  defaultKind: "bullet" as ListKind,
  /** 旧版写在正文里的勾选标记（只读兼容，新数据不再生成） */
  legacyChecked: "x",
} as const;

export type ListLine = {
  kind: ListKind;
  /** 数字序号；无序项为 null */
  number: number | null;
  /** 旧版写在正文里的勾选状态；新格式恒为 false，真实状态看 itemDone */
  done: boolean;
  /** 正文里是否带着旧版 `[ ]`（渲染时优先用 itemDone） */
  inlineState: boolean;
  indent: string;
  text: string;
};

/** 旧版带勾选框的清单行：`- [ ] 内容` / `12. [x] 内容`（读取兜底） */
const LEGACY_BULLET_RE = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/;
const LEGACY_NUMBER_RE = /^(\s*)(\d+)[.)]\s+\[([ xX])\]\s?(.*)$/;
/** 新格式：`- 内容` / `12. 内容` */
const PLAIN_BULLET_RE = /^(\s*)[-*+]\s+(.*)$/;
const PLAIN_NUMBER_RE = /^(\s*)(\d+)[.)]\s+(.*)$/;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** 解析一行：是清单项就返回结构，否则 null */
export function parseListLine(line: string): ListLine | null {
  const legacyNumber = LEGACY_NUMBER_RE.exec(line);
  if (legacyNumber) {
    return {
      kind: "number",
      number: Number(legacyNumber[2]),
      done: legacyNumber[3] !== " ",
      inlineState: true,
      indent: legacyNumber[1],
      text: legacyNumber[4],
    };
  }
  const legacyBullet = LEGACY_BULLET_RE.exec(line);
  if (legacyBullet) {
    return {
      kind: "bullet",
      number: null,
      done: legacyBullet[2] !== " ",
      inlineState: true,
      indent: legacyBullet[1],
      text: legacyBullet[3],
    };
  }
  const number = PLAIN_NUMBER_RE.exec(line);
  if (number) {
    return {
      kind: "number",
      number: Number(number[2]),
      done: false,
      inlineState: false,
      indent: number[1],
      text: number[3],
    };
  }
  const bullet = PLAIN_BULLET_RE.exec(line);
  if (bullet) {
    return {
      kind: "bullet",
      number: null,
      done: false,
      inlineState: false,
      indent: bullet[1],
      text: bullet[2],
    };
  }
  return null;
}

export function isListLine(line: string): boolean {
  return parseListLine(line) !== null;
}

/** 按解析结果重新拼一行（转换样式时用） */
export function buildListLine(item: ListLine): string {
  const prefix =
    item.kind === "number" && item.number != null
      ? `${item.indent}${item.number}${CHECKLIST_CONFIG.numberSuffix}`
      : `${item.indent}${CHECKLIST_CONFIG.bulletPrefix}`;
  return `${prefix}${item.text}`;
}

/** 去掉一行的清单标记，得到纯文字（单行预览、搜索摘要用） */
export function stripListMarkers(line: string): string {
  const parsed = parseListLine(line);
  return parsed ? parsed.text : line;
}

/** 勾选状态的键：条目文字（去掉首尾空白） */
export function itemKey(text: string): string {
  return text.trim();
}

/** 解析条目字段里的勾选状态（JSON），坏数据当作没有 */
export function parseItemStates(raw: string | null | undefined): Record<string, boolean> {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const states: Record<string, boolean> = {};
    for (const [key, done] of Object.entries(value as Record<string, unknown>)) {
      if (done === true) states[key] = true;
    }
    return states;
  } catch {
    return {};
  }
}

/** 序列化勾选状态；空状态直接存 `{}`，不存 null */
export function serializeItemStates(states: Record<string, boolean>): string {
  return JSON.stringify(states);
}

/** 只保留正文里还存在的条目的状态（删行/改字后清理陈旧键） */
export function pruneItemStates(
  states: Record<string, boolean>,
  content: string,
): Record<string, boolean> {
  const alive = new Set<string>();
  for (const line of content.split("\n")) {
    const parsed = parseListLine(line);
    if (parsed) alive.add(itemKey(parsed.text));
  }
  const next: Record<string, boolean> = {};
  for (const [key, done] of Object.entries(states)) {
    if (done && alive.has(key)) next[key] = true;
  }
  return next;
}

/** 任务标题 = 正文里第一行有内容的文字（侧边栏、日历格子、待办面板等处用） */
export function entryTitle(content: string): string {
  for (const line of content.split("\n")) {
    const text = stripListMarkers(line).trim();
    if (text) return text;
  }
  return "";
}

/**
 * 整段转换样式：把所有清单行统一成 `kind`。
 * 转数字时按连续块重新编号 1、2、3；转圆点时去掉序号。
 */
export function convertListStyle(content: string, kind: ListKind): string {
  let counter = 0;
  return content
    .split("\n")
    .map((line) => {
      const parsed = parseListLine(line);
      if (!parsed) {
        counter = 0;
        return line;
      }
      if (kind === "number") {
        counter += 1;
        return buildListLine({ ...parsed, kind, number: counter });
      }
      return buildListLine({ ...parsed, kind, number: null });
    })
    .join("\n");
}

/** 保存前清理：去掉末尾空清单项（回车后还没打字的 `- `）与多余空行 */
export function pruneTrailingEmptyItems(content: string): string {
  const lines = content.split("\n");
  while (lines.length > 0) {
    const last = lines[lines.length - 1];
    const parsed = parseListLine(last);
    const isEmptyItem = parsed !== null && parsed.text.trim() === "";
    if (isEmptyItem || last.trim() === "") lines.pop();
    else break;
  }
  return lines.join("\n");
}

/** 统计清单进度（详情页/卡片上可显示 2/5） */
export function checklistProgress(
  content: string,
  states: Record<string, boolean> = {},
): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const line of content.split("\n")) {
    const parsed = parseListLine(line);
    if (!parsed) continue;
    total += 1;
    if (states[itemKey(parsed.text)] ?? parsed.done) done += 1;
  }
  return { total, done };
}

/**
 * 回车时插入下一行：
 * - 清单项 → 延续同类型（数字序号 +1）
 * - 空清单项 → 退出清单（删掉标记，留一个空行）
 * - 其它（标题/段落）→ 按当前选择的样式开始一个新的清单项
 */
export function insertListBreak(
  content: string,
  caret: number,
  defaultKind: ListKind = CHECKLIST_CONFIG.defaultKind,
): { value: string; caret: number } {
  const safe = clamp(caret, 0, content.length);
  const lineStart = content.lastIndexOf("\n", Math.max(0, safe - 1)) + 1;
  const nextBreak = content.indexOf("\n", safe);
  const lineEnd = nextBreak === -1 ? content.length : nextBreak;
  const line = content.slice(lineStart, lineEnd);

  const parsed = parseListLine(line);

  // 空清单项上回车：退出清单
  if (parsed && parsed.text.trim() === "") {
    return {
      value: content.slice(0, lineStart) + content.slice(safe),
      caret: lineStart,
    };
  }

  if (parsed) {
    const nextPrefix =
      parsed.kind === "number" && parsed.number != null
        ? `${parsed.indent}${parsed.number + 1}${CHECKLIST_CONFIG.numberSuffix}`
        : `${parsed.indent}${CHECKLIST_CONFIG.bulletPrefix}`;
    return {
      value: `${content.slice(0, safe)}\n${nextPrefix}${content.slice(safe)}`,
      caret: safe + 1 + nextPrefix.length,
    };
  }

  // 普通行（标题/段落）：按当前选择的样式开始清单
  const nextPrefix =
    defaultKind === "number" ? `1${CHECKLIST_CONFIG.numberSuffix}` : CHECKLIST_CONFIG.bulletPrefix;
  return {
    value: `${content.slice(0, safe)}\n${nextPrefix}${content.slice(safe)}`,
    caret: safe + 1 + nextPrefix.length,
  };
}

/** 供 UI 展示的序号文字：无序是 •，有序是「1.」 */
export function markerText(item: ListLine): string {
  if (item.kind === "number" && item.number != null) return `${item.number}.`;
  return CHECKLIST_CONFIG.bulletGlyph;
}
