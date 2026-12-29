# Unitree Support 使用与运维说明

**维护入口已迁移至[独立仓库](https://github.com/Msy-yy/Msy-yy-unitree-support)。** 请在新仓库提交变更并查阅[最新使用说明](https://github.com/Msy-yy/Msy-yy-unitree-support/blob/main/USAGE.zh-CN.md)。当前目录保留原始版本，更新这里的代码不会触发正式站部署。

[正式站](https://unitree-support.vercel.app/) · [管理后台](https://unitree-support.vercel.app/admin) · [试问指南](https://unitree-support.vercel.app/admin#test) · [G1 日志示例](https://unitree-support.vercel.app/?guide=sop-g1-1-1-1&product=g1)

1.0 版包含 286 个客户可查的英文主题，覆盖 G1、H2、R1、A2 和 A2W。20 个安全事项在技术负责人核实前只提供现象、风险提示和联系支持的指引。待核参数和未获准对外展示的原图未纳入客户版。请从后台 **History** 按需查看原始内部版本，保留内部可见性。审核通过后在客户版上补充经确认的步骤。

客户页面和管理后台使用英文。下文保留界面中的按钮名称，便于对照操作。应用位于仓库的 `support/` 目录。运行仓库根目录的 NextChat 会打开另一个应用。

**部署代码与发布 SOP 是两个独立操作。** 正式站只检索已公开发布且适用于当前型号的指南。新建正式库没有已发布内容时，客户可能得到追问或人工支持提示。管理员可以先在后台试问草稿。

| 使用者 | 入口 | 能做什么 |
| --- | --- | --- |
| 客户 | 正式站 `/` | 无需登录，提问、上传截图、查看已发布指南和人工联系方式 |
| 组内测试人员 | 负责人单独分发的预览链接 | 输入 **Team password** 进入只读测试，使用独立的内部草稿副本 |
| 管理员 | 正式站 `/admin` | 输入 **Admin password**，管理型号、内容、模型和联系方式。当前为单管理员模式 |

## 1. 客户怎样提问

1. 用英文写明型号、现象和完整错误码。可先点 **Select model**，也可直接提问。例如 `How do I upload robot logs on G1?`。没有对应公开指南时，系统无法提供该操作步骤。
2. 需要补充截图时点 **Upload image**。请先遮盖客户信息、序列号和密钥。未开启 Vision 时浏览器会识别英文文字，请检查文字后再发送。开启 Vision 后，图片可能传给配置的模型供应商。
3. 根据追问选择型号或故障类型。点 **View full guide** 打开图文指南。桌面端可以对照聊天和右侧指南，手机端在独立面板查看。
4. 问题解决后点 **Solved**。仍有问题时点 **Still unresolved** 或 **Contact support**。出现危险迹象、型号不符或安全前提不明确时，请停止尝试并联系技术支持。
5. 换一个问题时点 **New chat**。聊天记录只保留在当前页面，刷新后不会恢复。

## 2. 组内怎样验收

使用测试链接和单独分发的口令登录。看到 **Internal drafts** 提示后再开始。组内预览使用站内检索和浏览器截图识别，不调用外部模型，不写入正式问题队列，也没有编辑或发布权限。草稿仅用于内容审核，请勿据此操作实机。

| 试问内容 | 检查重点 |
| --- | --- |
| `How to upload app logs` | 有多个适用型号时应追问型号。选 G1 后检查指南标题、步骤顺序和配图 |
| `G1 XYZ-980` | 未知故障码应转人工，不能套用相近故障的步骤 |
| `My G1 is overheating` | 应提示联系技术支持，避免继续引导操作 |

示例结果取决于测试副本。反馈时记录型号、脱敏问题、实际回答、预期回答和指南版本。完成后点 **Sign out**。组内副本与正式库相互独立，代码更新、正式库编辑或下架均不会自动刷新副本。若发现敏感内容，立即通知负责人撤销分享并更新副本。

## 3. 管理员怎样维护知识库

登录后先在 **Overview** 查看草稿与上线情况。菜单可直接通过下表中的路径打开。

| 菜单 | 路径 | 常用操作 |
| --- | --- | --- |
| Products | `/admin#products` | 新增或停用型号，维护系列和别名 |
| Documents | `/admin#documents` | 按来源查看条目，导入文档 |
| Guides | `/admin#guides` | 编辑、筛选、审核、发布、下架和恢复历史版本 |
| Test chat | `/admin#test` | 比较内部草稿与客户可见版本的回答 |
| Unresolved issues | `/admin#issues` | 追踪转人工的问题，完善指南 |
| Contact channels | `/admin#contacts` | 配置客户联系入口 |
| AI models | `/admin#models` | 配置供应商、模型和密钥 |
| Activity log | `/admin#activity` | 核查导入、修改和发布等操作 |

### 导入与编辑

1. 在 **Products → New product** 填写产品名、系列和逗号分隔的别名，确认启用后点 **Save product**。已有型号无需重复添加。
2. 在 **Documents → Import document** 选择 **Upload file** 或 **Paste text**。可下载 **Sample SOPs** 查看格式。示例只用于隔离环境演练。
3. 点 **Preview drafts**，核对拆分数量、标题、步骤和 **Product scope**。保留 **Internal only**，再点 **Import … drafts**。**All products** 同时适用于未来新增型号，专用指南请逐一指定型号。
4. 在 **Guides** 打开条目，或点 **New guide** 手工新建。对照 **Source** 核实文档名、章节、页码和版本。填写摘要、关键词、错误码与 **Safety note**。在步骤中用 **Upload image** 补图，检查图片与步骤一一对应。
5. 在 **Answer format** 选择 **Direct answer**（简答）、**All steps**（完整步骤）或 **Guided troubleshooting**（逐步排障）。检查 **Preview** 后点 **Save draft**。

网页支持可选中文字的 PDF、DOCX、TXT 和 Markdown。它提取文字，不归档原始文件或自动提取内嵌图片。扫描页应先做文字识别并校对。每份文件最多 120 MB，DOCX 最多 12 MB，PDF 最多 300 页。每批最多 50 节、35 万字符，每节最多 10 万字符。遇到空白页或跨页表格时可分段粘贴。

### 试问、审核和发布

在 **Test chat** 中先用 **Local · drafts** 验证型号匹配、错误码、追问和转人工。该模式仅在浏览器内匹配，可能返回未经核实的草稿。**AI · private search** 只将测试输入和按需添加的图片交给模型，草稿在站内检索。**AI · published** 按客户可见范围测试。三种模式都不会发布内容或产生客户工单。

只有完成技术审核并获准对外公开的条目才能执行以下操作。请逐条核实适用硬件和固件、操作前提、警告、参数单位、插图及外链，移除私人联系方式和内部资料地址。缺少依据时继续保留内部草稿。

1. 打开条目，把 **Visibility** 改为 **Public after publishing**，点 **Save draft**。
2. 点 **Mark reviewed → Confirm review**。审核内部条目不会将其公开。修改内容或可见性并重新保存后需要重新审核。
3. 点 **Publish**，核对弹窗中的标题、版本、可见性和范围后确认。批量操作前检查每一条的适用型号，内部条目请逐条审核。
4. 在无登录状态的独立浏览器窗口复测正确型号、错误型号和未知故障码。核实实际返回的版本，确认没有内部文字或未授权图片。

**发现错误时**，先点 **Unpublish** 并确认，再复测客户入口。编辑已发布的公开指南时，新草稿不会替换旧线上版本。改成 **Internal only** 并保存会立即撤下旧线上版本。点 **History → Restore v… as draft** 可以把历史内容恢复成新草稿。恢复内部版本同样会撤下线上版本。重新上线前再次审核和发布。

### 转人工与问题跟踪

当前客户可通过 [support@unitree.com](mailto:support@unitree.com) 和 [Support ticket](https://global-serviceconsole.unitree.com/#/login?redirect=/work-order) 联系支持。工单需要登录宇树服务系统。WhatsApp 和微信留待管理员补充。

在 **Contact channels** 填写 Email、含国家区号的 WhatsApp 号码、WeChat ID 和 HTTPS 工单表单地址，点 **Save contacts**。从客户页逐个检查入口。未配置的渠道会显示 **Not connected**。客户自行联系或提交表单，平台不会自动发消息或创建外部工单。

**Unresolved issues** 汇总问题类别、型号、原因和次数，不提供完整对话回放。选择 **Investigating** 跟进，使用 **Edit guide** 或 **Create draft** 完善内容，复测通过后改为 **Resolved**。

## 4. 配置与验证模型

不配置外部模型时仍可检索指南。模型用于识别问题和辅助匹配，操作说明来自匹配的指南。请仅启用已获授权的供应商与能力。

1. 运维人员在服务端 `MODEL_ALLOWED_HOSTS` 加入准确的主机名，多个主机用英文逗号分隔。保留其他仍在使用的主机。修改环境变量后重新部署。
2. 打开 **AI models**，按需分别配置 **Chat**、**Vision**、**Embedding** 和 **Reranking**。填写 **Provider**、**Model ID**、**Endpoint URL** 与 **API key**。每个型号必须支持相应接口。更换供应商或地址后需要重新输入对应密钥。
3. 使用 HTTPS 基础地址，按供应商要求保留版本路径，例如 `https://api.openai.com/v1`。不要附加 `/chat/completions` 等具体操作路径。逐项点 **Test connection**，连接测试可能产生费用。确认需要的角色已启用，再点 **Save model settings**。
4. 在 **Test chat** 使用脱敏问题复测。直接匹配、危险问题或空的公开库可能跳过模型调用。连接成功并不保证型号匹配正确。

启用外部模型后，供应商可能收到客户问题、图片或公开指南的部分字段。若无权将原文发给供应商，请保留 `AI_IMPORT=0`。开启 AI 辅助导入前先确认资料传输范围。

## 5. 部署与数据维护

### Vercel 正式环境

- Vercel 的生产分支为 `main`。提交前在 Vercel 的 **Settings → Git** 确认当前关联的仓库。建议从该仓库的 `main` 创建功能分支，验证后发起 Pull Request。合并到 `main` 或直接推送应用改动会触发生产构建。构建成功后核对线上提交和版本，无需再同步旧的预览分支。
- 使用本仓库时，Root Directory 设为 `support`。若独立仓库的根目录已包含应用的 `package.json`，保留默认的仓库根目录。框架选 Next.js，运行时选 Node.js 24，使用项目默认安装和构建命令。
- 在 Production 单独设置 `SUPPORT_MODE=live`、专用 PostgreSQL 的 `DATABASE_URL`、高强度 `ADMIN_PASSWORD` 及独立、稳定的 `SESSION_SECRET`。该密钥用于保护会话和已保存的模型凭据，须与数据库分开备份。
- `team-testing` 分支仅在对应 Preview 范围设置 `SUPPORT_MODE=team`、独立的 `TEAM_PASSWORD`、`SESSION_SECRET` 和权限受限的 `TEAM_DATABASE_URL`。具体表结构与授权见 [英文部署文档](README.md#read-only-team-testing)。不要给所有预览分支提供生产凭据。
- 推送后在 Vercel **Deployments** 核对项目、分支、提交与 **Ready** 状态。分别检查首页能否加载产品、后台能否读取指南、客户能否查看已批准版本。静态首页可打开并不能说明数据库连接成功。

### Docker 私有化部署

使用 Docker Compose 和独立 PostgreSQL。首次部署从仓库根目录执行以下命令。

```sh
cd support
umask 077
cp -n .env.example .env
```

在服务器私下编辑 `.env`，设为 `SUPPORT_MODE=live`，分别生成并填写 `ADMIN_PASSWORD`、`SESSION_SECRET`、`POSTGRES_PASSWORD`。使用 HTTPS 反向代理时，`APP_ORIGIN` 填写对外完整来源，包含协议、域名和必要端口，不含路径。只有受信代理会覆盖客户端 IP 请求头时才开启 `TRUST_PROXY=1`。

```sh
docker compose up -d --build
docker compose ps
```

默认入口为 `http://127.0.0.1:3000`。数据库使用命名卷。停止服务可执行 `docker compose down`，保留数据卷。现有 Compose 配置用于正式或演示模式，不包含组内预览专用变量。

### 升级、备份和回退

1. 升级前记录现有提交、环境变量名称、线上指南数量和版本。使用托管数据库快照或 PostgreSQL 备份工具保存完整数据库，包含指南、历史版本、插图和配置。在隔离环境演练恢复。
2. 在隔离的 Node.js 24 环境中进入 `support/`，执行 `npm ci`、`npm run typecheck`、`npm test` 和 `npm run build`。核实没有将密钥、资料包、数据库备份、客户截图或原始 PDF 提交到 Git。
3. 应用异常时回退至上一个已验证的 Vercel 部署，或用之前的提交重新构建容器。代码回退不会回退数据库。单条指南错误优先使用 **Unpublish** 和 **History**，避免覆盖其他人最近的变更。
4. 迁移后核对历史、插图权限、模型连接及客户可见范围。新部署不会从 GitHub 自动获得原站数据。需要导入私有图文草稿包时，参照 [私有导入说明](README.md#private-review-and-production) 先做 `--check` 校验。该工具会跳过已有 ID，不能用于恢复完整数据库。

## 6. 快速排查

| 现象 | 优先检查 |
| --- | --- |
| 客户搜不到后台有的指南 | 查看可见性、审核与实际发布版本，再核实型号已启用且适用。仅保存或审核不会上线 |
| 组内内容与正式后台不一致 | 确认访问的是指定预览分支，检查只读副本的生成时间和纳入范围 |
| 组员打不开预览 | 使用完整分享链接，确认未过期。进入 **Team sign-in** 后使用组内口令，勿转发管理员密码 |
| 保存模型时提示主机未批准 | 核对对应环境的白名单、端口、HTTPS 地址和最近一次部署。连接失败再核对版本路径、模型权限及额度 |
| 导入或保存提示容量不足 | 缩小插图并分批导入。请求体上限为 4 MB，后台条目和版本等数据另有约 3.4 MB 的整体限制。整体超限时先备份，再规划存储扩容 |
| 页面报版本冲突 | 在安全位置暂存修改，刷新后台，核对他人最新版本后重新编辑 |
