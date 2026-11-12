#!/usr/bin/env node
/**
 * xinfeimd 内存原始测量采集器（零依赖 Node ESM）
 *
 * 职责边界：只输出原始测量，不写 verdict、不修改 budget.json、不判定通过。
 * 判定主体是 scripts/check-gates.mjs 的 G-14 / G-15（契约 C-18）。
 * 无运行进程时输出 status="no_process" + measured_mb=null，禁止把 0 当测量值。
 *
 * 用法：
 *   node scripts/collect-memory.mjs --doc=idle
 *   node scripts/collect-memory.mjs --doc=large_doc
 *   node scripts/collect-memory.mjs --doc=idle --out=docs/benchmarks/memory
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...parts) => path.join(ROOT, ...parts);
const BUDGET = P('docs', 'benchmarks', 'memory', 'budget.json');
const DEFAULT_OUT = P('docs', 'benchmarks', 'memory');

const args = process.argv.slice(2);
const scenario = (args.find((a) => a.startsWith('--doc=')) || '--doc=idle').split('=')[1];
const outDir = path.resolve(ROOT, (args.find((a) => a.startsWith('--out=')) || '').split('=')[1] || DEFAULT_OUT);

if (!['idle', 'large_doc'].includes(scenario)) {
  console.error('未知 --doc: ' + scenario + '（合法值 idle / large_doc）');
  process.exit(1);
}

let limit = null;
try {
  const budget = JSON.parse(fs.readFileSync(BUDGET, 'utf8'));
  limit = budget.baselines?.[scenario]?.limit ?? null;
} catch (e) {
  console.error('budget.json 读取失败: ' + e.message);
  process.exit(1);
}

// 按父进程归组汇总应用主进程 + WebView2 子进程的工作集，口径与 PRD 6.1 一致。
const PS = [
  "$ErrorActionPreference='SilentlyContinue';",
  "$roots = @(Get-CimInstance Win32_Process -Filter \"Name='xinfeimd.exe'\" | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize);",
  "if ($roots.Count -eq 0) { '{\"roots\":0,\"total_mb\":null,\"processes\":[]}' }",
  "else {",
  "  $ids = @($roots.ProcessId);",
  "  $kids = @(Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $ids -contains $_.ParentProcessId } | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize);",
  "  $all = @($roots) + @($kids);",
  "  $sum = ($all | Measure-Object -Property WorkingSetSize -Sum).Sum;",
  "  $obj = @{ roots = $roots.Count; total_mb = [math]::Round($sum/1MB,2); processes = @($all) };",
  "  $obj | ConvertTo-Json -Depth 4 -Compress",
  "}",
].join(' ');

let status = 'collect_error';
let measured = null;
let processes = [];
let note = '';

if (process.platform !== 'win32') {
  status = 'unsupported_platform';
  note = '当前采集口径仅实现 Windows；其它平台需补实现后才可采集，不得伪造数据。';
} else {
  try {
    const raw = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
    const parsed = JSON.parse(String(raw).trim());
    processes = Array.isArray(parsed.processes) ? parsed.processes : [];
    if (Number(parsed.roots) === 0 || parsed.total_mb === null || parsed.total_mb === undefined) {
      status = 'no_process';
      note = '未检测到运行中的 xinfeimd 主进程；measured_mb 保持 null，不判通过。';
    } else if (typeof parsed.total_mb === 'number' && Number.isFinite(parsed.total_mb)) {
      status = 'ok';
      measured = parsed.total_mb;
      note = '原始测量值（工作集之和），判定归 G-15；脚本不产出 verdict。';
    } else {
      status = 'collect_error';
      note = 'PowerShell 返回结构异常，未采到数值。';
    }
  } catch (e) {
    status = 'collect_error';
    note = '采集命令执行失败: ' + e.message;
  }
}

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const outFile = path.join(outDir, 'run-' + stamp + '-' + scenario + '.json');

const sample = {
  schema: 'xinfeimd.memory-sample/1',
  produced_at: new Date().toISOString(),
  scenario,
  measured_mb: measured,
  budget_limit_mb: limit,
  per_module: {},
  processes,
  status,
  evidence_paths: [path.relative(ROOT, outFile).replace(/\\/g, '/')],
  note,
};

// per_module 需由前端 Performance API / 台账导出补齐，采集器不猜测分项。
if (status === 'ok') sample.note += ' per_module 为空表示分项尚未接入，G-15 不得据此判通过。';

try {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(sample, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(sample, null, 2));
  console.log('采集结果: ' + path.relative(ROOT, outFile).replace(/\\/g, '/'));
} catch (e) {
  console.error('采集结果写入失败: ' + e.message);
  process.exit(1);
}
