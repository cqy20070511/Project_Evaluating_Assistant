# 先例覆盖核验与专项实验

这里的任务是判断一篇给定摘要能否共同支持一组必要条件。输入条件已拆分，和网页接收自然语言提案的评测流程有区别。请先完成[本地环境准备](../../README.md#本地运行)。

## 运行一个真实样例

在仓库根目录执行下列 PowerShell 命令。当前版本使用默认 Ollama 模型目录和 [V2 清单](v2/freeze.json) 所记录的 Qwen3 权重。模型主体保持不变，仓库内的 `.npy` 文件为小型分类器参数。

```powershell
$python = (Resolve-Path .\.venv\Scripts\python.exe).Path
Set-Location breakthrough-review/novelty-training
& $python score.py v4/example.json --v5
```

[样例](v4/example.json)要求论文采用可逆映射。请对照 `sources[0].hard_balanced` 下的三个结果。

- `crossReview` 保存 V3 交叉复核的判断。
- `qualifierReview` 保存 V4 的独立核验和分歧处理。
- `v5.parts` 列出原句、限制词和同一段引文上的删词测试。留意 `invertible` 对应的 `before` 和 `after`。支持分不能解释为新颖性概率。

自定义输入应含 2 至 6 个 `parts`，每项提供英文 `requirement`。每个 `source` 包含 `id`、`text` 和含有该片段的 `fullContext`。若 `text` 就是完整摘要，可设置 `textKind` 为 `full_abstract`。缺少完整材料可能产生未知或需要复核的结果。

## 复现 V5 对照

以下命令接续上面的工作目录与 `$python`。仓库提供冻结的输入、判定规则、分类器和校验清单。逐篇推理结果没有提交，首次运行需要生成，耗时显著长于单篇示例。

```powershell
& $python baseline_v5.py
& $python run_v5.py
& $python compare_v5.py first
& $python baseline_v5b.py
& $python run_v51.py
& $python compare_v5.py replay
& $python compare_v5.py confirm
```

| 运行 | 结果文件 | 怎样使用 |
| --- | --- | --- |
| `first` | `v5/summary.json` | 在 28 篇摘要上评估 V5.0 |
| `replay` | `v5/replay-summary.json` | 在同一批上调试 V5.1，不能用作独立验证 |
| `confirm` | `v5b/summary.json` | 在另 16 篇未用于修订的摘要上评估 V5.1 |

每篇有一条摘要支持的主张和一条高度相似的困难负例。FP 是把依据不足判为完整覆盖，FN 是漏掉已有完整证据。`app_union` 重放的是提醒规则，并未测量人工复核后的正确率。标签按摘要构造，未经过独立专家盲标。两批不能合并宣称泛化准确率。

## 修改或重新训练前

- `engine.py`、评测清单和输入按原始字节校验。请避免批量转换换行符或自动格式化冻结文件。若校验失败，先检查 Git 状态、模型版本与数据版本。
- `train_v2.py`、`fit.py` 等保留了早期分类器研究代码。重新训练需要先提取特征，并会覆盖对应的参数和清单。建议在单独副本中进行。只有从头提取基座输出层的 `probe.py` 还需要 `gguf==0.18.0`。
- 网页使用 [packet_ledger.py](packet_ledger.py) 在 V5.1 结果上追加人工提醒。批量实验中的自动改判仅用于对照，网页保留原始交叉复核结论。
