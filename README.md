# paperT

面向中国内地学生的论文辅助工具。项目按最终方案拆分为前端、Go API、Python Worker 和共享类型，Web 与微信小程序共用业务模型。

## 目录

```text
paperT/
  apps/client/          Taro + React，构建 H5 与微信小程序
  packages/contracts/   前后端共享的任务、错误和 API 类型
  services/api/         Go HTTP API
  services/worker/      Python 后台任务 Worker
  docs/                 项目方案与决策文档
```

## 当前状态

当前版本已经提供第一版可用闭环：

- 前端提供生成图表、基础数据分析和引用去重整理；粘贴的引用检查在端侧运行，DOCX 引用对应检查经 Go API 转发给 Python Worker，默认不调用 AI。
- Go API 提供健康检查、内存任务接口，并把 DOCX 检查请求转发给 Worker。
- Python Worker 提供可停止的心跳、`/healthz` 健康检查和 DOCX 引用检查；持久任务队列将在下一步接入 PostgreSQL。
- 复杂的文档解析、正式查重和 AI 辅助仍按 `docs/项目最终方案.md` 的边界逐项实现，不把 AI 作为必需依赖。

## 本地启动

### Go API

```powershell
cd services/api
go mod tidy
go run ./cmd/api
```

默认监听 `http://localhost:8080`，健康检查地址为 `http://localhost:8080/healthz`。

### 前端

```powershell
pnpm install
pnpm dev:client
```

微信小程序构建：

```powershell
pnpm dev:weapp
```

### Python Worker

```powershell
pnpm dev:worker
```

Worker 默认监听 `http://127.0.0.1:8090/healthz`，可以用下面的命令验证：

```powershell
Invoke-RestMethod http://127.0.0.1:8090/healthz
```

开发阶段 Worker 只输出轮询心跳，不连接生产数据库；接入 PostgreSQL 前不会处理真实论文文件。

## 约束

- AI 全局默认关闭，只有用户主动打开当前任务开关时才允许调用模型。
- 常规图表、基础数据分析和引用整理优先在端侧完成。
- DOCX 引用检查上传到 Worker，在内存中提取正文段落并检查数字引用与编号参考文献；文件大小上限为 10 MB，本检查不调用 AI、不改写原文件。
- 不使用微信云开发；所有云端能力通过自有服务器提供。
- 不在 API 进程中执行 DOCX、Excel、AI 等慢任务。
