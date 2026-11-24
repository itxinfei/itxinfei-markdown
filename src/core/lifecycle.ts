/**
 * M-8 / G-14：统一生命周期台账。
 *
 * 所有 M 机制的释放动作（监听器、定时器、订阅、对象 URL、Worker、缓存、
 * AI 上下文）必须经 register(docId, scope, type, disposer) 登记，
 * 在文档关闭/组件销毁时由 dispose(docId) 按登记逆序统一释放——
 * 禁止各组件各自清理而漏项（方案 7.1）。
 *
 * 契约约束：
 * - 台账条目字段：docId / scope / type / createdAt / releasedAt / releasedBy。
 * - dispose 返回 { released, remaining }；remaining > 0 记 ERROR。
 * - exportLedger 导出快照，供 S-08 与 G-14 核对（remaining 必须为 0）。
 */

export type ResourceType =
  | "listener"
  | "timer"
  | "subscription"
  | "object-url"
  | "worker"
  | "cache"
  | "ai-context";

export interface LedgerEntry {
  docId: string;
  scope: string;
  type: ResourceType;
  createdAt: string;
  releasedAt: string | null;
  releasedBy: string | null;
  /** 释放函数不导出到快照，仅内部持有。 */
  readonly disposer?: () => void | Promise<void>;
}

export interface DisposeResult {
  released: number;
  remaining: number;
}

/** 台账快照（G-14 / S-08 读取，不含 disposer 函数）。 */
export interface LedgerSnapshot {
  entries: Array<Omit<LedgerEntry, "disposer">>;
  active: number;
  remaining: number;
}

/** docId -> 条目数组，登记顺序即数组顺序，释放时逆序遍历。 */
const ledger = new Map<string, LedgerEntry[]>();

function now(): string {
  return new Date().toISOString();
}

/**
 * 登记一个可释放资源。同一 docId + scope + type 可登记多条，
 * 不做去重（每次 register 对应一次真实资源分配）。
 * 返回取消登记函数（仅从台账移除，不执行 disposer）——供调用方在资源
 * 已自行释放时避免重复 dispose，属例外路径。
 */
export function register(
  docId: string,
  scope: string,
  type: ResourceType,
  disposer: () => void | Promise<void>
): () => void {
  if (typeof disposer !== "function") {
    throw new TypeError("register 的 disposer 必须是函数");
  }
  const entry: LedgerEntry = {
    docId,
    scope,
    type,
    createdAt: now(),
    releasedAt: null,
    releasedBy: null,
    disposer,
  };
  const bucket = ledger.get(docId) ?? [];
  bucket.push(entry);
  ledger.set(docId, bucket);

  return () => {
    const current = ledger.get(docId) ?? [];
    const idx = current.indexOf(entry);
    if (idx >= 0) current.splice(idx, 1);
    if (!current.length) ledger.delete(docId);
  };
}

/**
 * 释放指定文档的全部资源，按登记逆序执行。
 * 单个 disposer 抛错不阻断其余释放（尽力释放），但会记 ERROR 并在
 * remaining 中计入该条目——真实失败不掩盖。
 */
export async function dispose(docId: string): Promise<DisposeResult> {
  const bucket = ledger.get(docId);
  if (!bucket || !bucket.length) return { released: 0, remaining: 0 };

  let released = 0;
  let remaining = 0;
  for (let i = bucket.length - 1; i >= 0; i -= 1) {
    const entry = bucket[i];
    if (entry.releasedAt) continue;
    try {
      await entry.disposer?.();
      entry.releasedAt = now();
      entry.releasedBy = "dispose";
      released += 1;
    } catch (error) {
      remaining += 1;
      console.error(
        `[lifecycle] dispose 失败 docId=${docId} scope=${entry.scope} type=${entry.type}`,
        error
      );
    }
  }

  /* 已全部释放的文档从活跃台账移除；有失败则保留以便重试与审计。 */
  const stillActive = bucket.filter((e) => !e.releasedAt);
  if (!stillActive.length) ledger.delete(docId);
  else ledger.set(docId, stillActive);

  if (remaining > 0) {
    console.error(`[lifecycle] docId=${docId} 释放后 remaining=${remaining}（方案 7.1：应为 0）`);
  }
  return { released, remaining };
}

/** 导出台账快照。active=未释放条目数，remaining 同义（供 G-14 判定 =0）。 */
export function exportLedger(): LedgerSnapshot {
  const entries: Array<Omit<LedgerEntry, "disposer">> = [];
  for (const bucket of ledger.values()) {
    for (const e of bucket) {
      const { disposer: _ignored, ...rest } = e;
      entries.push(rest);
    }
  }
  const active = entries.filter((e) => e.releasedAt === null).length;
  return { entries, active, remaining: active };
}

/** 仅供单元验证：清空台账（生产代码不应调用）。 */
export function __resetForTest(): void {
  ledger.clear();
}

/* S-08 演练需要在真实窗口里读台账快照，而台账是模块内闭包、CDP 无法触及。
   仅在开发构建暴露只读入口（S-08 用 exportLedger，其余供单测）；
   import.meta.env.DEV 为 false 时整块被构建移除——生产包无任何用户可触达入口。 */
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__xinfeiLifecycle = {
    exportLedger,
    register,
    dispose,
  };
}
