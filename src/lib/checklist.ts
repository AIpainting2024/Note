/**
 * v0.15 行级清单
 *
 * 任务正文按行存储，清单项以 Markdown 任务列表的形式内嵌在正文里：
 *
 *     整理周报
 *     - [ ] 汇总本周记录
 *     - [x] 补上风险口径
 *     1. [ ] 第一步
 *
 * 勾选状态直接写在 `[ ]` / `[x]` 上，不额外建表：渲染层把它变成「圆圈勾选」，
 * 编辑层在回车时自动补标记。所有可调参数集中在 CHECKLIST_CONFIG。
 */

export type ListKind = "bullet" | "number";

export const CHECKLIST_CONFIG = {
  /** 无序列表在正文里的前缀 */
  bulletPrefix: "- ",
  /** 有序列表前缀的分隔符（`2` + `. `） */
  numberSuffix: ". ",
  /** 未勾选 / 已勾选的方括号内容 */
  uncheckedBox: " ",
  checkedBox: "x",
  /** 渲染时显示的原点符号 */
  bulletGlyph: "•",
  /** 标题行回车后默认开始的清单类型 */
  defaultKind: "bullet" as ListKind,
} as const;

export type ListLine = {
  kind: ListKind;
  /** 数字序号；无序项为 null */
  number: number | null;
  done: boolean;
  indent: string;
  text: string;
};

/** 带勾选框的清单项：`- [ ] 内容` / `12. [x] 内容` */
const CHECKBOX_BULLET_RE = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/;
const CHECKBOX_NUMBER_RE = /^(\s*)(\d+)[.)]\s+\[([ xX])\]\s?(.*)$/;
/** 没带勾选框的裸列表：用户手打「- 」「1. 」时，回车会把它升级成清单项 */
const BARE_BULLET_RE = /^(\s*)[-*+]\s+(.*)$/;
const BARE_NUMBER_RE = /^(\s*)(\d+)[.)]\s+(.*)$/;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** 解析一行：是清单项就返回结构，否则 null */
export function parseListLine(line: string): ListLine | null {
  const numbered = CHECKBOX_NUMBER_RE.exec(line);
  if (numbered) {
    return {
      kind: "number",
      number: Number(numbered[2]),
      done: numbered[3] !== " ",
      indent: numbered[1],
      text: numbered[4],
    };
  }
  const bullet = CHECKBOX_BULLET_RE.exec(line);
  if (bullet) {
    return {
      kind: "bullet",
      number: null,
      done: bullet[2] !== " ",
      indent: bullet[1],
      text: bullet[3],
    };
  }
  return null;
}

export function isListLine(line: string): boolean {
  return parseListLine(line) !== null;
}

/** 按解析结果重新拼一行（勾选状态翻转时用） */
export function buildListLine(item: ListLine): string {
  const box = item.done ? CHECKLIST_CONFIG.checkedBox : CHECKLIST_CONFIG.uncheckedBox;
  const prefix =
    item.kind === "number" && item.number != null
      ? `${item.indent}${item.number}${CHECKLIST_CONFIG.numberSuffix}`
      : `${item.indent}${CHECKLIST_CONFIG.bulletPrefix}`;
  return `${prefix}[${box}]${item.text ? ` ${item.text}` : ""}`;
}

/** 去掉一行的清单标记，得到纯文字（单行预览、搜索摘要用） */
export function stripListMarkers(line: string): string {
  const parsed = parseListLine(line);
  if (parsed) return parsed.text;

  const bareBullet = BARE_BULLET_RE.exec(line);
  if (bareBullet) return bareBullet[2];

  const bareNumber = BARE_NUMBER_RE.exec(line);
  if (bareNumber) return bareNumber[3];

  return line;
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
 * 整段转换样式（v0.16）：把所有清单行统一成 `kind`。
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

/** 翻转第 index 行的勾选状态；不是清单行时原样返回 */
export function toggleListLine(content: string, index: number): string {
  const lines = content.split("\n");
  const line = lines[index];
  if (line == null) return content;
  const parsed = parseListLine(line);
  if (!parsed) return content;
  lines[index] = buildListLine({ ...parsed, done: !parsed.done });
  return lines.join("\n");
}

/** 保存前清理：去掉末尾空清单项（回车后还没打字的 `- [ ]`）与多余空行 */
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
export function checklistProgress(content: string): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const line of content.split("\n")) {
    const parsed = parseListLine(line);
    if (!parsed) continue;
    total += 1;
    if (parsed.done) done += 1;
  }
  return { total, done };
}

/**
 * 回车时插入下一行：
 * - 清单项 → 延续同类型（数字序号 +1）
 * - 裸「- 」「1. 」→ 先把本行升级成带勾选框的清单项，再插入下一项
 * - 空清单项 → 退出清单（删掉标记，留一个空行）
 * - 其它（标题/段落）→ 开始一个新的清单项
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
        ? `${parsed.indent}${parsed.number + 1}${CHECKLIST_CONFIG.numberSuffix}[${CHECKLIST_CONFIG.uncheckedBox}] `
        : `${parsed.indent}${CHECKLIST_CONFIG.bulletPrefix}[${CHECKLIST_CONFIG.uncheckedBox}] `;
    return {
      value: `${content.slice(0, safe)}\n${nextPrefix}${content.slice(safe)}`,
      caret: safe + 1 + nextPrefix.length,
    };
  }

  // 裸列表：升级本行 + 插入下一项
  const bareBullet = BARE_BULLET_RE.exec(line);
  const bareNumber = BARE_NUMBER_RE.exec(line);
  if (bareBullet || bareNumber) {
    const indent = (bareBullet ?? bareNumber)![1];
    const rest = bareBullet ? bareBullet[2] : bareNumber![3];
    const numbered = Boolean(bareNumber);
    const startNumber = bareNumber ? Number(bareNumber[2]) : null;
    const currentLine = numbered
      ? `${indent}${startNumber}${CHECKLIST_CONFIG.numberSuffix}[${CHECKLIST_CONFIG.uncheckedBox}]${rest ? ` ${rest}` : ""}`
      : `${indent}${CHECKLIST_CONFIG.bulletPrefix}[${CHECKLIST_CONFIG.uncheckedBox}]${rest ? ` ${rest}` : ""}`;
    const delta = currentLine.length - line.length;
    const upgraded = content.slice(0, lineStart) + currentLine + content.slice(lineEnd);
    const caretAfter = clamp(safe + delta, lineStart, lineStart + currentLine.length);
    const nextPrefix =
      numbered && startNumber != null
        ? `${indent}${startNumber + 1}${CHECKLIST_CONFIG.numberSuffix}[${CHECKLIST_CONFIG.uncheckedBox}] `
        : `${indent}${CHECKLIST_CONFIG.bulletPrefix}[${CHECKLIST_CONFIG.uncheckedBox}] `;
    return {
      value: `${upgraded.slice(0, caretAfter)}\n${nextPrefix}${upgraded.slice(caretAfter)}`,
      caret: caretAfter + 1 + nextPrefix.length,
    };
  }

  // 普通行（标题/段落）：按当前选择的样式开始清单
  const nextPrefix =
    defaultKind === "number"
      ? `1${CHECKLIST_CONFIG.numberSuffix}[${CHECKLIST_CONFIG.uncheckedBox}] `
      : `${CHECKLIST_CONFIG.bulletPrefix}[${CHECKLIST_CONFIG.uncheckedBox}] `;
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
