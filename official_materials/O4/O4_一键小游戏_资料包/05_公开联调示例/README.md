# 公开联调示例

`sample_submission/` 是一份故意带错的示例提交，用来熟悉提交自检工具的输出。其中的配置、截图和源码都只是占位，不代表正确答案。示例截图是 74 字节的占位图，仅用于联调；正式提交必须附真实页面截图，评委按核查表逐项查看。G05、G06 的需求取自 `03_样例数据/prompts_examples.md` 第 5、6 条，改成了单站点版本：评测需求集中的 G 类需求都只涉及一个站点，多站点需求的处理方式见 `config_schema.md` 1.5.1 节。

示例提交的 `input_text` 来自 `prompts_examples.md`，与正式需求集（`06_需求评测集/inputs.json`）的题目文本不同。如果对示例提交加 `--inputs 06_需求评测集/inputs.json` 运行，会因 input_text 不符出现错误——这是正常的，示例只用来演示格式，不是正式需求集的参考答案。

在本目录下运行（Windows 上把 `python3` 换成 `py -3` 或 `python`）：

    python3 ../04_本地工具/submission_check.py sample_submission

输出应与 `expected_output.txt` 一致。
