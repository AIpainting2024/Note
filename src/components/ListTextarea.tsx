import { useEffect, useLayoutEffect, useRef } from "react";
import { insertListBreak, type ListKind } from "../lib/checklist";
import { cn } from "../lib/cn";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/Cmd + Enter */
  onSave?: () => void;
  onEscape?: () => void;
  onBlur?: () => void;
  onPaste?: React.ClipboardEventHandler<HTMLTextAreaElement>;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  rows?: number;
  ariaLabel?: string;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** 回车新起清单时用哪种样式（圆点 / 数字） */
  markerKind?: ListKind;
};

/**
 * v0.15：任务录入/编辑用的多行框。
 * 回车 = 换行并自动补清单标记（`- [ ] ` / `2. [ ] `），Shift+Enter = 纯换行，
 * Ctrl/Cmd+Enter = 保存。高度随内容自动增长，不出滚动条。
 */
export function ListTextarea({
  value,
  onChange,
  onSave,
  onEscape,
  onBlur,
  onPaste,
  placeholder,
  autoFocus,
  className,
  rows = 1,
  ariaLabel,
  inputRef,
  markerKind = "bullet",
}: Props) {
  const localRef = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? localRef;
  const pendingCaret = useRef<number | null>(null);

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  // 内容变化后重新撑开高度，并把光标放回回车后的位置
  useLayoutEffect(() => {
    grow();
    const el = ref.current;
    if (!el) return;
    if (pendingCaret.current != null) {
      const caret = pendingCaret.current;
      pendingCaret.current = null;
      el.setSelectionRange(caret, caret);
    }
  }, [value]);

  useEffect(() => {
    if (autoFocus) {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [autoFocus]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={rows}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onPaste={onPaste}
      onBlur={onBlur}
      onChange={(e) => {
        onChange(e.target.value);
        grow();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;

        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          onSave?.();
          return;
        }

        if (e.key === "Escape") {
          e.preventDefault();
          onEscape?.();
          return;
        }

        if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          const el = e.currentTarget;
          const start = el.selectionStart ?? value.length;
          const end = el.selectionEnd ?? start;
          const base = start === end ? value : value.slice(0, start) + value.slice(end);
          const { value: next, caret } = insertListBreak(base, start, markerKind);
          pendingCaret.current = caret;
          onChange(next);
        }
      }}
      className={cn(
        "w-full resize-none overflow-hidden bg-transparent text-ink focus:outline-none",
        className,
      )}
    />
  );
}
