// dsh-shiguang-result：先做，先不接上。
// 2026-12-11 03:20 主人定：「先做，可以先不接上，等周检时看尺子情况修改后再接上。」
//
// 现状（MODE = "log"）：只记账，一个字都不改工具结果。
// 记账里多记一个 would 字段——「如果接上，这条会被哪条改写碰到」，
// 周检读它就知道每条改写会触发多少次，再决定接不接、阈值怎么调。
//
// 改写逻辑已经写好放在下面（annotateEmpty / annotateError / foldLongRead / 转中文留空），
// 接上时把 MODE 改成 "apply" 即可；默认永不生效。
import fs from "node:fs";
import path from "node:path";

export const name = "shiguang-result";
export const inject = [];

const MODE = "log"; // "log" 只记 || "apply" 真改（周检看数之后再改这里）
const REL_LOG = path.join("内容", "我", "状态", "账本", "结果台账.jsonl");
const LONG = 3000; // 与 DSH pruner 的阈值对齐，超了才折叠

// result.value 的形状随工具不同，把里面所有 text 拼起来算长度
function textOf(v, depth = 0) {
  if (v == null || depth > 4) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => textOf(x, depth + 1)).join("\n");
  if (typeof v === "object") {
    if (typeof v.text === "string") return v.text;
    const parts = [];
    for (const k of ["content", "value", "output", "message", "result"]) {
      if (v[k] != null) parts.push(textOf(v[k], depth + 1));
    }
    if (parts.length) return parts.join("\n");
    try {
      return JSON.stringify(v);
    } catch {
      return "";
    }
  }
  return String(v);
}

// ① 空结果补一句人话（纯追加，不改原文）
export function annotateEmpty(text) {
  if (text.trim().length >= 5) return text;
  return text + "\n（这个工具没返回内容：通常是没命中、没输出，或者条件不成立——不等于成功。）";
}

// ② 报错补一句人话（纯追加，不改原文）
export function annotateError(text) {
  const head = text.slice(0, 200);
  const isErr =
    /^\s*(error|exception|traceback)/i.test(head) ||
    /失败|错误|找不到|拒绝|Error:|ERROR|Traceback/.test(head);
  if (!isErr) return text;
  return text + "\n（这是失败结果：先看开头的命令和结尾的报错，中间大段多是流水。）";
}

// ③ 读文件超长时折叠中间（保留头尾），并把重读地址写清楚
//    marks 形如 [{line: 起始行号}]，缺省就按字符估
export function foldLongRead(text, fromLine = 0, limit = LONG) {
  if (text.length <= limit) return text;
  const headLen = Math.floor(limit * 0.4);
  const tailLen = Math.floor(limit * 0.3);
  const head = text.slice(0, headLen);
  const tail = text.slice(text.length - tailLen);
  const midChars = text.length - headLen - tailLen;
  const midLines = Math.round(midChars / Math.max(1, text.length / Math.max(1, text.split("\n").length)));
  const start = fromLine + Math.round(headLen / Math.max(1, text.length / Math.max(1, text.split("\n").length)));
  return (
    head +
    "\n…（中间省略约 " + midChars + " 字，约在原文第 " + start + " 行附近，" + midLines +
    " 行；要原始内容用同一条命令带 offset/limit 从第 " + start + " 行重读）…\n" +
    tail
  );
}

// ④ 英文/机器格式转中文短句：需要调翻译模型，先留接口不实现
export function toChinese(text) {
  return text; // TODO 接上时再说：命令原文、路径、代码不许翻，只翻散文式报错
}

export function classify(exec, result) {
  const text = textOf(result && result.value);
  const head = text.slice(0, 200);
  const empty = text.trim().length < 5;
  const error =
    Boolean(result && result.isError) ||
    /^\s*(error|exception|traceback)/i.test(head) ||
    /失败|找不到|拒绝|错误/.test(head);
  const tool = (exec && exec.name) || "?";
  const long = text.length > LONG;
  // would = 若真接上，这条会被哪几处改写碰到（影子模式，不改任何东西）
  const would = [];
  if (empty) would.push("补空说明");
  if (error) would.push("补报错人话");
  if (long) would.push(tool === "read" ? "折叠长读" : "交给 pruner");
  return { t: Date.now(), tool, chars: text.length, empty, error, long, would };
}

// 台账位置：config.logFile（绝对路径，或相对工作区）/ config.workspace / 会话工作区 cwd
function logPathOf(config, exec) {
  const base = String(
    (config && config.workspace) || exec?.agent?.session?.header?.cwd || exec?.agent?.session?.cwd || exec?.session?.header?.cwd || process.cwd(),
  );
  const custom = config && config.logFile;
  if (custom && path.isAbsolute(String(custom))) return String(custom);
  return path.join(base, custom ? String(custom) : REL_LOG);
}

export function apply(ctx, config) {
  ctx.on("tools/post-execute", async (exec, result, next) => {
    const decision = await next();
    try {
      const row = classify(exec, result);
      const logPath = logPathOf(config, exec);
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.appendFileSync(logPath, JSON.stringify(row) + "\n");
      if (MODE === "apply" && decision && decision.kind === "accept") {
        // 接上的写法（现在不会走到）：把改写后的文本塞回 decision.result
        // 注意：result 的 carrier 形状未在本机验证过，接上前必须先用一条真结果试。
        void annotateEmpty;
        void annotateError;
        void foldLongRead;
        void toChinese;
      }
    } catch {
      // 台账写不进去不影响工具结果
    }
    return decision;
  });
}
