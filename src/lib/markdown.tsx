import { Check } from "lucide-react";
import React from "react";
import { attachmentSrc, useAttachmentVersion } from "./attachments";
import { itemKey, markerText, parseListLine, type ListLine } from "./checklist";
import { cn } from "./cn";

const INLINE =
  /(!\[[^\]\n]*\]\([^)\n]+\))|(\*\*[^*\n]+\*\*)|(`[^`\n]+`)|(\[[^\]\n]+\]\([^)\n]+\))|(\*[^*\n]+\*)/g;

/** 整行就是一张图片：`![](att:12)` */
const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)]+)\)$/;

/** 正文里的图片：`att:<id>` 由附件缓存换成 asset 协议地址 */
function AttachmentImg({ src, alt }: { src: string; alt?: string }) {
  useAttachmentVersion();

  if (!src.startsWith("att:")) {
    return <span className="text-[11.5px] text-ink-faint">[图片]</span>;
  }
  const id = Number.parseInt(src.slice(4), 10);
  const url = Number.isFinite(id) ? attachmentSrc(id) : undefined;

  if (!url) {
    return (
      <span className="my-1 inline-flex items-center gap-1 rounded border border-dashed border-line px-2 py-1 text-[11px] text-ink-faint">
        图片未加载
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={alt || "图片"}
      loading="lazy"
      className="my-1.5 max-h-[420px] max-w-full rounded-lg border border-line object-contain"
    />
  );
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];

    if (token.startsWith("![")) {
      const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      nodes.push(<AttachmentImg key={`im${i++}`} src={image?.[2] ?? ""} alt={image?.[1]} />);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={`b${i++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={`c${i++}`}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      nodes.push(
        <a key={`a${i++}`} href={link?.[2]} target="_blank" rel="noreferrer">
          {link?.[1]}
        </a>,
      );
    } else {
      nodes.push(<em key={`i${i++}`}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** 清单项前面的圆圈勾选（v0.15）：勾上后整行划线变灰 */
function CircleCheck({
  done,
  onToggle,
}: {
  done: boolean;
  onToggle?: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? "取消勾选清单项" : "勾选清单项"}
      disabled={!onToggle}
      onClick={(event) => {
        event.stopPropagation();
        onToggle?.();
      }}
      className={cn(
        "mt-[3px] flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full border transition-colors",
        done ? "border-accent bg-accent text-white" : "border-line bg-panel",
        onToggle && !done && "hover:border-ink-faint",
        !onToggle && "cursor-default",
      )}
    >
      {done && <Check size={9} strokeWidth={3} />}
    </button>
  );
}

type MarkdownProps = {
  text: string;
  /** 行级清单的勾选状态（键是条目文字）；缺省表示不显示圆圈 */
  itemStates?: Record<string, boolean>;
  /** 提供时清单项的圆圈可点（只有待办才传）；不提供则按普通列表渲染 */
  onToggleItem?: (text: string, done: boolean) => void;
};

type ListEntry = { type: "plain" | "check"; text: string; line: ListLine | null; index: number };

/** 轻 Markdown：加粗、斜体、行内代码、链接、无序列表、行级清单，不做 HTML 注入。 */
export function Markdown({ text, itemStates, onToggleItem }: MarkdownProps) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let list: ListEntry[] = [];
  let listType: "plain" | "check" | null = null;
  let key = 0;

  const flushList = () => {
    if (list.length === 0) return;
    const isCheck = listType === "check";
    blocks.push(
      <ul
        key={`ul${key++}`}
        className={isCheck ? "checklist" : undefined}
      >
        {list.map((item) =>
          isCheck && item.line ? (
            (() => {
              const line = item.line;
              const done = itemStates?.[itemKey(line.text)] ?? line.done;
              return (
                <li key={`li${item.index}`} className="flex items-start gap-1.5">
                  <CircleCheck
                    done={done}
                    onToggle={
                      onToggleItem
                        ? () => onToggleItem(itemKey(line.text), !done)
                        : undefined
                    }
                  />
                  <span className="w-3 shrink-0 pt-[1px] text-right text-[11.5px] leading-[1.5] text-ink-faint">
                    {markerText(line)}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1",
                      done && "text-ink-faint line-through",
                    )}
                  >
                    {renderInline(line.text)}
                  </span>
                </li>
              );
            })()
          ) : (
            <li key={`li${item.index}`}>{renderInline(item.text)}</li>
          ),
        )}
      </ul>,
    );
    list = [];
    listType = null;
  };

  const push = (type: "plain" | "check", entry: ListEntry) => {
    if (listType && listType !== type) flushList();
    listType = type;
    list.push(entry);
  };

  lines.forEach((line, index) => {
    const imageLine = IMAGE_LINE.exec(line.trim());
    if (imageLine) {
      flushList();
      blocks.push(
        <div key={`img${key++}`}>
          <AttachmentImg src={imageLine[2]} alt={imageLine[1]} />
        </div>,
      );
      return;
    }

    const checklistLine = parseListLine(line);
    if (checklistLine && onToggleItem) {
      // 只有待办（传了 onToggleItem）才画圆圈并吃掉序号
      push("check", {
        type: "check",
        text: checklistLine.text,
        line: checklistLine,
        index,
      });
      return;
    }

    const listMatch = /^\s*[-*]\s+(.*)$/.exec(line);
    if (listMatch) {
      push("plain", { type: "plain", text: listMatch[1], line: null, index });
      return;
    }

    flushList();
    if (line.trim() === "") return;
    blocks.push(<p key={`p${key++}`}>{renderInline(line)}</p>);
  });
  flushList();

  return <div className="entry-body">{blocks}</div>;
}

/** 搜索结果命中片段：\u0001 与 \u0002 之间为命中文字 */
export function HighlightedSnippet({ snippet }: { snippet: string }) {
  const parts = snippet.split(/[\u0001\u0002]/);
  return (
    <span>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            className="rounded-[3px] bg-accent-soft px-0.5 text-ink"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </span>
  );
}
