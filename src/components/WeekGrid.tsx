import { Check, Clock } from "lucide-react";
import { useMemo } from "react";
import { isEffectivelyDone } from "../lib/entries";
import { useCalendarRange } from "../hooks/useEntries";
import { api, errorText } from "../lib/api";
import { entryTitle } from "../lib/checklist";
import { cn } from "../lib/cn";
import { dueLabel, parseDay, slotOf, TIME_SLOTS, timeOf, todayStr, WEEKDAYS, weekDays } from "../lib/dates";
import type { Entry } from "../lib/types";
import { useUI } from "../stores/ui";

const ROWS = [{ key: "allDay", label: "全天" }, ...TIME_SLOTS.map((s) => ({ key: s.key, label: s.label }))];
/** 「记录」区每列最多先显示几条，超出的折叠成「还有 N 条」 */
const RECORDS_VISIBLE = 3;

type Props = {
  day: string;
  onOpenDay: (day: string) => void;
};

/**
 * 周视图（v0.16 起与月视图口径一致）：
 * - 有截止日的任务：按截止时间落在对应日期列的时间段里，可拖到别的日期改期；
 * - 没有截止日的内容（记录 / 任务）：按**录入日**落在那一列最下方的「记录」区。
 */
export function WeekGrid({ day, onOpenDay }: Props) {
  const days = useMemo(() => weekDays(day), [day]);
  const { entries, loading, error } = useCalendarRange(days[0], days[6]);
  const today = todayStr();

  const byDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const d of days) map.set(d, []);
    for (const e of entries) {
      if (!e.dueDate) continue;
      map.get(e.dueDate)?.push(e);
    }
    return map;
  }, [entries, days]);

  // 没设截止日：按录入日归类（与月视图同一规则）
  const recordsByDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const d of days) map.set(d, []);
    for (const e of entries) {
      if (e.dueDate) continue;
      map.get(e.day)?.push(e);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    return map;
  }, [entries, days]);

  const moveTo = async (entryId: number, targetDay: string) => {
    try {
      await api.updateEntry(entryId, { dueDate: targetDay });
      useUI.getState().bumpRevision();
    } catch (err) {
      console.error(errorText(err));
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      {error && <p className="px-1 pb-2 text-[12px] text-danger">{error}</p>}
      {loading && <p className="px-1 pb-2 text-[12px] text-ink-faint">加载中…</p>}

      <div className="grid min-w-[500px]" style={{ gridTemplateColumns: "40px repeat(7, minmax(0,1fr))" }}>
        {/* 表头：星期 + 日期（点击进入日视图） */}
        <div />
        {days.map((d) => {
          const date = parseDay(d);
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onOpenDay(d)}
              className={cn(
                "border-b border-line px-1 pb-1.5 pt-1 text-center",
                isToday && "bg-accent-soft/40",
              )}
            >
              <span className={cn("block text-[10.5px]", isToday ? "text-accent" : "text-ink-faint")}>
                周{WEEKDAYS[date.getDay()]}
              </span>
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12.5px]",
                  isToday ? "bg-accent font-semibold text-white" : "text-ink",
                )}
              >
                {date.getDate()}
              </span>
            </button>
          );
        })}

        {/* 时间轴行：只放有截止日的任务 */}
        {ROWS.map((row) => (
          <div key={row.key} className="contents">
            <div className="border-b border-line/60 px-1 py-1.5 text-right text-[10px] text-ink-faint">
              {row.label}
            </div>
            {days.map((d) => {
              const items = (byDay.get(d) ?? []).filter((t) => slotOf(t.dueTime) === row.key);
              return (
                <div
                  key={`${d}-${row.key}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = Number(e.dataTransfer.getData("text/plain"));
                    if (id) void moveTo(id, d);
                  }}
                  className={cn(
                    "min-h-[52px] space-y-1 border-b border-r border-line/60 p-1",
                    d === today && "bg-accent-soft/20",
                  )}
                >
                  {items.map((t) => (
                    <TodoChip key={t.id} entry={t} onClick={() => onOpenDay(t.day)} />
                  ))}
                </div>
              );
            })}
          </div>
        ))}

        {/* 记录区：没设截止日的内容，按录入日陈列（与月视图一致） */}
        <div className="contents">
          <div className="border-b border-line/60 px-1 py-1.5 text-right text-[10px] text-ink-faint">
            记录
          </div>
          {days.map((d) => {
            const list = recordsByDay.get(d) ?? [];
            return (
              <div
                key={`${d}-records`}
                className={cn(
                  "min-h-[46px] border-b border-r border-line/60 p-1",
                  d === today && "bg-accent-soft/20",
                )}
              >
                {list.slice(0, RECORDS_VISIBLE).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onOpenDay(d)}
                    title={`${entryTitle(e.content)} · ${timeOf(e.createdAt)}`}
                    className={cn(
                      "block w-full truncate text-left text-[11px] leading-snug hover:underline",
                      e.completedAt ? "text-ink-faint line-through" : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden
                      className="mr-1 inline-block h-[4px] w-[4px] shrink-0 rounded-full bg-ink-faint/70 align-middle"
                    />
                    {entryTitle(e.content)}
                  </button>
                ))}
                {list.length > RECORDS_VISIBLE && (
                  <button
                    type="button"
                    onClick={() => onOpenDay(d)}
                    className="text-[10.5px] text-ink-faint hover:text-accent"
                  >
                    还有 {list.length - RECORDS_VISIBLE} 条
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="px-1 pt-2 text-[11px] text-ink-faint">
        提示：有截止日的任务可拖到别的日期列改期；没有截止日的内容按录入日放在最下方「记录」区；点任意格子进入当天视图。
      </p>
    </div>
  );
}

function TodoChip({ entry, onClick }: { entry: Entry; onClick: () => void }) {
  const done = isEffectivelyDone(entry);
  const due = entry.dueDate ? dueLabel(entry.dueDate, entry.dueTime) : null;

  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(entry.id));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onClick}
      className={cn(
        "block w-full cursor-grab rounded border-l-2 px-1.5 py-1 text-left text-[11px] leading-snug transition-colors",
        "hover:brightness-110 active:cursor-grabbing",
        done
          ? "border-l-ink-faint bg-panel-2 text-ink-faint line-through"
          : due?.tone === "overdue"
            ? "border-l-danger bg-danger/10 text-ink"
            : due?.tone === "today"
              ? "border-l-warn bg-warn/10 text-ink"
              : "border-l-accent bg-accent-soft text-ink",
      )}
      title={`${entryTitle(entry.content)}${entry.dueTime ? ` · ${entry.dueTime}` : ""}`}
    >
      <span className="flex items-start gap-1">
        {done ? <Check size={10} className="mt-1 shrink-0" /> : <Clock size={10} className="mt-1 shrink-0 opacity-70" />}
        <span className="line-clamp-2">{entryTitle(entry.content)}</span>
      </span>
    </button>
  );
}
