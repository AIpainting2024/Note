-- v0.17：行级清单的勾选状态改存到条目字段
-- 正文里不再写 `[ ]` / `[x]`，清单行就是 `- 文字` / `1. 文字`；
-- 勾选状态放 item_done（JSON：{"条目文字": true}），旧数据由启动时的
-- db::normalize_legacy_items 迁移过来。

ALTER TABLE entries ADD COLUMN item_done TEXT;
