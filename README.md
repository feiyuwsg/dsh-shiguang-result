# 拾光·结果观测（dsh-shiguang-result）

每次工具返回记一行台账，供周检报数；只记录，不改结果。可单独安装。

## 做什么

- 监听 `tools/post-execute`，往工作区的 `内容/我/状态/账本/结果台账.jsonl` 追加一行：`{t,tool,chars,empty,error,long,would}`
- `would` 记下若接上改写会被哪一段命中（补空说明 / 补报错人话 / 折叠长读 / 交给 pruner），供周检调阈值
- 默认 `MODE = "log"`，一个字都不改工具结果；台账写不进去也不影响结果

## 配置

| 键 | 默认 | 说明 |
| --- | --- | --- |
| workspace | 会话工作区 cwd | 台账所在工作区 |
| logFile | 内容/我/状态/账本/结果台账.jsonl | 相对工作区的路径，或绝对路径 |

## 自检

`index.js` 导出 `classify` 与四个改写函数，可直接用 node 调。
