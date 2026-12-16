# 见微 · Netlify 在线版

本目录独立部署。不要上传上级目录，不要把 public 文件夹单独拖到 Netlify Drop，静态发布不会部署后台函数。不需要本地 Ollama、Python 或长期运行的个人电脑。

## 1. 准备账号

- [Supabase](https://supabase.com/dashboard) 新建独立项目。打开 SQL Editor，在新查询中粘贴本目录 setup.sql 全文并运行一次。脚本只创建 jw_jobs、jw_daily 表及 jw_create 函数。重复安装不会清表。
- 在 Authentication 中启用邮箱密码登录，关闭公开注册。在 Users 里用 Create new user 创建成员，勾选确认邮箱或完成邮箱验证。只允许已确认、且位于 ALLOWED_EMAILS 的邮箱登录。密码通过 Supabase 后台管理。不要为团队成员共用账号。
- 准备项目的 Project URL 和一个后端专用 Secret key（sb_secret_…）。不能用 publishable 或 anon 代替。不要把数据库密码作为 API 密钥。此密钥权限很高，必须只存在于 Netlify 生产环境的 Functions 环境变量中。
- [DeepSeek](https://platform.deepseek.com/api_keys) 创建专用 API Key，检查余额、模型访问权限及使用条款。不要上传需要保密且未经授权外发的研究内容。

## 2. 发布

Windows 已安装 Node.js 22.12+ 或 24 时，可解压后双击 **部署到Netlify.cmd**，在浏览器登录 [Netlify](https://app.netlify.com/)。首次运行按 CLI 提示创建一个新站点或关联自己的见微站点，确认团队和站点名。发布前会安装依赖并运行测试。首次未配置变量时，访客只能看到登录页和未配置提示。

其他系统在本目录运行以下命令（需要网络）。
```sh
npm ci --include=dev
npm test
npx --yes netlify-cli@27.29.0 login
npm run deploy
```
从完整 Git 仓库导入 Netlify 时，将 Base directory 设为 `jianwei-online`。若只发布这个子目录的独立副本，使用副本根目录。构建命令为 `npm run build`，发布目录为 `public`，函数目录为 `netlify/functions`。不要把真实密钥放在 Git、netlify.toml、public、聊天记录或 API 请求截图中。

## 3. 配置 Netlify

在站点 Project configuration → Environment variables 增加下列变量。作用域要包含 Functions，密钥只给 Production 环境。若通过 CLI 部署，设置后重新执行 npm run deploy。Git 站点可触发新生产部署。请勿用包含未受信任代码的分支部署读取生产密钥。

|变量|内容|
|---|---|
|SUPABASE_URL|项目 HTTPS URL，例如 https://xyz.supabase.co|
|SUPABASE_SECRET_KEY|服务端 Secret key|
|DEEPSEEK_API_KEY|模型 API Key|
|ALLOWED_EMAILS|允许登录的邮箱，多个以英文逗号分隔|
|SITE_ORIGIN|唯一正式网址，例如 https://example.netlify.app ，不含路径。省略时使用 Netlify 的 URL 变量。设自定义域名后同步修改并重发|
|DAILY_LIMIT|可选，每个账号每天最多提交次数，默认 10，按 UTC 换日。取消、失败、删除均不返还|
|REVIEW_MODEL|可选，默认 deepseek-flash|
|VERIFY_MODEL|可选，默认 deepseek-v4-pro|
|OPENALEX_API_KEY|可选，OpenAlex 检索使用。也可改用 arXiv 或内置论文库|

如要限制浏览器入口以外的访问，注意不要用整站密码或防火墙阻止应用自身调用 /.netlify/functions/review-background。该入口验证服务器签名和时间戳。访问时请使用 SITE_ORIGIN 指定的网址，部署预览地址不能提交任务。改网址后须同步配置。

## 4. 上线验收

1. 打开正式网址。未登录时不应显示任何报告。登录受邀账号，载入示例，确认已选择 CalibRAG 论文。
2. 仅在可以产生 API 费用时提交。刷新详情查看阶段，登录后可从评测记录返回。每个用户同时允许一个任务，后台函数最多运行 15 分钟，超过约 16 分钟再查看会标记为失败。密码登录会话最长一小时，过期后重新登录即可。取消会阻止后续阶段，已经发出的模型请求可能仍会计费。
3. 检查条件拆解、引文、实验分支和审计。人工判为有支持时须提供摘要原句。试用文本、JSON 和打印导出。换另一个账号后无法查看前一账号的记录。
4. 接口 401 检查邮箱、密码、验证状态和白名单，403 检查 SITE_ORIGIN 和账号切换。503 检查函数环境变量、Supabase 项目状态和建表。后台派发失败时检查站点域名及 Netlify Functions 列表。模型报错时检查余额和模型名。

## 处理范围和限制

登录请求由 Netlify 转交 Supabase Auth，令牌使用安全的 HttpOnly 会话 Cookie。数据库启用 RLS，撤销匿名和普通账号对表与 RPC 的直接权限。后端先从 Supabase 验证用户，再按 owner_id 查询和更新。Supabase 管理员、托管服务商和模型服务商仍可能处理数据。退出登录清除当前标签页草稿，云端评测记录需手动删除。历史列表展示最近 500 条，删除不影响备份及已导出的副本。

论文检索包含 InnoEval 的 217 条题名和摘要（见 data/LICENSE），在线检索按用户选择发送关键词。仅有两份演示提案，未附本地项目记录。提交后正文、资源和论文摘要会进入 Supabase 和 DeepSeek。采用结构校验、完整摘要交叉复核、独立提示下的限定证据核对及偏移审计。与本地 DeBERTa 删词法不同，在线版向第二个模型发送摘要和条件，不给它第一轮结论。两模型来自同一供应商，错误可能相关，不能复用本地 FP/FN 结果。一次评测会产生多次模型调用。模型结论只针对给定证据，不代表全球新颖性或专家结论。

测试使用隔离的 PostgreSQL 引擎及模拟服务响应，不能代替真实账号上线验收。参考 [Netlify 后台函数](https://docs.netlify.com/build/functions/background-functions/)、[Supabase API keys](https://supabase.com/docs/guides/api/api-keys)、[DeepSeek API](https://api-docs.deepseek.com/) 和 [InnoEval 数据来源](https://github.com/zjunlp/InnoEval/blob/main/dataset/conference_points.jsonl)。
## V5 逐项举证与反事实检查

在线版在拆解提案时提取限制短语，服务端检查它们在条件中的原始位置、唯一性及分词边界。只允许确定性删除一处短语，保留条件中其他内容。核验模型只接收一篇完整摘要和待核实的条件，逐一判断每个限定本身及删词后的主张。已核实引文的独立肯定判断可以复用，缺失或存在交叉复核冲突时另核原条件。每批最多 12 个核验项，每条主张最多检查 3 个限定。限制词提取可能不全，删词也可能改变语法。超出预算、短语边界无效、模型未输出限定字段或引文无法回溯时转人工复查。

每次评测的 JSON 中 cp.v5 保存逐篇记录。supported 表示给定材料中有可定位的模型支持判断，missing 表示未见依据，uncertain 表示证据含糊或核验失败。删词后得到支持不能证明原条件也成立。V5 不会替换原交叉复核结论。复核可能产生额外 API 费用，旧记录不会自动重算。只更新现有应用代码即可使用，无需迁移数据库或增加密钥。
