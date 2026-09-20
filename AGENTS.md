# paperT 协作

两边打开同一仓库即可。不实时同步聊天。

## 先判定是否触发交接

每次开始工作先按下面的规则判断，不能仅因为用户提到了 “Cursor” 或 “Codex” 就触发：

- **触发交接**：用户明确说“切换到/从 Cursor（或 Codex）”“交接”“接手”“继续上一边的工作”等，或明确要求读取/更新交接状态。
- **不触发交接**：用户说“看/读/检查 Cursor 的改动”“比较 diff”“检查代码”等。这类请求只检查工作区和代码，不读写 `.agents/handoff.md`。
- **仍然不确定**：按“不触发交接”处理，并在回复中说明没有读取交接文件；不要擅自读写。

只有触发交接时，才允许读或写 `.agents/handoff.md`。普通开发、审查、查看 diff 都不要碰它。

## 交接时的固定顺序

- **切过来/接手**：先读一次 `.agents/handoff.md`（没有就跳过），再按其中的地址读取必要原文；不要重做已完成项。
- **切走/交给另一边**：先读一次现有 `.agents/handoff.md` 以保留旧地址，再覆盖写入当前状态：来自、做了什么、验证、不要回退、下一步、相关文件。 “可回查上下文”只追加新地址并去重，不删除旧条目。
- 交接文件只写短状态，不写成长日志。

地址：Codex 用 `codex://threads/<id>`，本地 `%USERPROFILE%\.codex\sessions\`；Cursor 用对话 UUID，本地 `%USERPROFILE%\.cursor\projects\d-MyPrograms-paperT\agent-transcripts\<uuid>\<uuid>.jsonl`。

文件已 gitignore。
