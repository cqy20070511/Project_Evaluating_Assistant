# 见微 | 科研提案评测助手

见微帮助研究者在开题前回答两个问题。**已有论文覆盖了提案的哪些条件？下一次实验怎样排除其他解释？**

输入中英文提案、可用资源和最多三篇论文摘要，工作台会把判断对应到原句，标出需要复核的分歧，并给出最小对照实验建议。可以并排比较两个版本，保存人工意见，导出文本、JSON 或打印为 PDF。

[本地运行](#本地运行) · [在线部署](#在线部署) · [评测方法](#评测方法) · [运行测试](#运行测试) · [使用手册](提案评测使用说明.md)

![见微本地工作台载入问答置信度校准示例](docs/studio.png)

## 选择运行方式

| | 本地工作台 | Netlify 在线版 |
| --- | --- | --- |
| 适用场景 | 个人试验、在本机审阅未公开提案 | 受邀团队成员分别登录使用 |
| 评审与复核 | Ollama 上的 Qwen3 4B，英文 DeBERTa 辅助核验 | Netlify Functions 调用 DeepSeek 的评审和核验模型 |
| 数据位置 | 浏览器草稿和本机记录 | Supabase 保存评测记录，模型服务处理评测材料 |
| 入口 | [启动提案评测.cmd](启动提案评测.cmd) | [部署说明](jianwei-online/README.md) |

## 本地运行

已验证的环境为 Windows x64、Node.js 24、Python 3.9 x64（含 `py` 启动器）和 Ollama。Python 依赖使用对应的 CPU 版 wheel。请先安装这些工具并启动 Ollama，再在 PowerShell 中执行下列命令。

```powershell
git clone https://github.com/cqy20070511/Project_Evaluating_Assistant.git
cd Project_Evaluating_Assistant
ollama pull qwen3:4b-instruct-2507-q4_K_M

py -3.9 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements-local.txt
.\.venv\Scripts\python.exe scripts\prepare_local.py

node breakthrough-review/studio/launch.mjs --open
```

首次准备需要联网。脚本下载 DeBERTa 模型和英文词性标注数据，并逐个核对 SHA-256。已通过校验的文件会复用。日常使用时，双击根目录的 **启动提案评测.cmd** 即可打开 [本地工作台](http://127.0.0.1:18746/)。评测期间请保持服务窗口开启。

### 第一次评测

1. 点击 **载入示例**。页面会填入问答置信度校准提案，并选中一篇 CalibRAG 论文。
2. 点击 **开始评测**。在 CPU 上可能需要几分钟，可以在 **评测记录** 中查看进度。
3. 打开 **证据核验**，查看论文是否真的说明了“每次检索五篇”和“按证据一致性重排”。如果只看到方法相似，继续查原文。
4. 点击 **编辑重评** 修改提案。第二次完成后，可用 **版本对比** 比较两次诊断。

提案正文支持 30 至 6500 个字符，每篇摘要支持 30 至 3200 个字符。正文、资源和所选摘要合计最多 11200 个字符。不选论文时仍可评估实验设计，增量贡献保留未知。

### 常见问题

- **本地模型未就绪**　用 `ollama list` 检查上面的完整模型名，并确认 Ollama 正在运行。`/api/health` 只检测本地评审服务。限定核验依赖需单独检查。
- **限定核验未完成**　运行 `.\.venv\Scripts\python.exe scripts\prepare_local.py --check`。若提示文件缺失或不匹配，去掉 `--check` 重试。工作台优先使用环境变量 `JIANWEI_PYTHON` 指定的解释器，其次是仓库内的 `.venv`，最后回退到 `py -3.9`。V4 的确认步骤和专项实验会读取当前用户默认 Ollama 目录中的指定模型权重。
- **检索结果不足**　内置库包含 217 篇论文摘要，可尝试英文方法名，手动添加完整摘要，或选择 arXiv 和 OpenAlex 联网检索。联网检索会将检索词发送到所选服务。

## 在线部署

在线版位于 [jianwei-online](jianwei-online/)，无需本地 Python 和 Ollama。先准备 Supabase 项目、受邀账号及 DeepSeek API 密钥，再按[完整部署说明](jianwei-online/README.md)初始化数据库、配置环境变量并验收。

从此 Git 仓库导入 Netlify 时，将 **Base directory** 设为 `jianwei-online`。该目录的 [netlify.toml](jianwei-online/netlify.toml) 已指定构建命令 `npm run build`、发布目录 `public` 和函数目录 `netlify/functions`。只上传静态文件会缺少登录与评测接口。

**数据与费用**　在线评测会向外部服务提交提案和摘要，并可能产生 API 费用。只处理获准外发的材料。真实密钥应保存在服务端环境变量中。本地工作台只监听回环地址，记录保存在 `breakthrough-review/studio/records/` 下的明文 JSON 中。此目录、项目私人提案库和模型缓存均不随仓库分发。

## 评测方法

| 维度 | 核心问题 |
| --- | --- |
| A 增量贡献 | 同一篇论文是否已有证据支持提案的全部必要条件？ |
| B 验证可行性 | 现有数据、算力和时间能否完成最小实验？ |
| C 机制辨识 | 匹配对照能否排除数据量、预算等其他解释？ |
| D 结果信息量 | 达标、未达标、实验失效会分别改变什么判断？ |
| E 条件价值 | 若达到目标，谁会据此改变决策？ |

只有 D 项使用 0 至 4 分量表。五项独立呈现，不加权为录用概率。报告会优先提示可能存在的完整先例、资源阻断、对照缺口和待复核证据。

**先例核验**　整体初判与逐项比对分开执行。每项肯定判断需要能定位的引文。多个来源的部分证据不能拼成单篇完整先例。两路判断冲突时，系统结合原提案和完整摘要重查，再检查报告文字是否夸大或遗漏证据。

**V5 限定检查**　例如，“在多数基准上优于基线”和“在多数基准上具有统计显著优势”需要不同的证据。系统比较删除限定前后的判断，提示值得复查的原句。V5 保留原判，由人核实分歧。

> 结论仅覆盖所选材料。摘要中未找到依据，不能证明全文未实现某项方法或全球首创。自动拆分、同义改写和跨语言转换仍可能遗漏限定，建议先核对提案原句与拆解条件。

## 运行测试

在仓库根目录执行本地测试。前两条使用模拟响应，Python 测试需要完成本地环境准备。

```powershell
node breakthrough-review/verify-novelty-checkpoints.mjs
node breakthrough-review/studio/verify-studio.mjs
.\.venv\Scripts\python.exe breakthrough-review\novelty-training\test_v5.py
```

在线版测试使用模拟的外部服务和隔离数据库，无需填入生产密钥。构建检查不会发布站点。

```sh
cd jianwei-online
npm ci --include=dev
npm test
npm run build
```

## 代码与数据

| 位置 | 内容 |
| --- | --- |
| [工作台](breakthrough-review/studio/) | 本地界面、任务队列、实验诊断和导出 |
| [新颖性检查](breakthrough-review/novelty-checkpoints.mjs) | 逐项引文核对、冲突复核和报告偏移检查 |
| [专项实验](breakthrough-review/novelty-training/README.md) | 结构化输入示例、分类器、冻结方案及复现命令 |
| [在线版](jianwei-online/) | 前端、后台函数、账号隔离、数据库初始化和测试 |
| [InnoEval](external-data/innoeval/) | 内置摘要的[来源记录](external-data/innoeval/provenance.json)与[原许可](external-data/innoeval/LICENSE) |

工作台使用生成模型从自然语言提案中提取条件。专项实验使用预先拆好的主张，实验指标不能直接当成网页整体准确率。
