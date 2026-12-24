#!/usr/bin/env node
/**
 * xinfeimd 门禁校验器（零依赖 Node ESM）
 *
 * 唯一判定主体，见 docs/大模型开发契约.md 第 3 章。
 * 禁止修改本文件的检查逻辑、白名单或适用阶段来使门禁变绿（C-19）；
 * 任何修改必须先走 CR 变更评估并重新生成 docs/.gate-baseline.json。
 *
 * 用法：
 *   node scripts/check-gates.mjs --stage=doc
 *   node scripts/check-gates.mjs --stage=stability   # 稳定性与内存专项（G-13～G-15）
 *   node scripts/check-gates.mjs --stage=release
 *   node scripts/check-gates.mjs --init-baseline --cr=CR-xx   # 仅走完 CR 六步后可用
 *
 * CR-22 / D-22：重取基线须带已在 PRD 0.4 登记的 CR 编号，并写 append-only 审计，
 * 防止「改基线文件 → 无痕重取」使 C-19 在技术上失效；CI 只允许判定，不更新 hash。
 *
 * 退出码：0 PASS / 1 FAIL / 2 BLOCK / 3 脚本自身错误
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const SRC = path.join(ROOT, 'src');
const GATES_DIR = path.join(DOCS, 'benchmarks', 'gates');
const BASELINE_PATH = path.join(DOCS, '.gate-baseline.json');
const STATE_PATH = path.join(DOCS, '.gate-state.json');
const REPORT_PATH = path.join(GATES_DIR, 'last-run.json');

const P = (...parts) => path.join(ROOT, ...parts);
const rel = (abs) => path.relative(ROOT, abs).replace(/\\/g, '/');
const read = (abs) => (fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null);
// CR-118：Windows 检出可能把 LF 变成 CRLF，按 LF 归一后再取 sha256，
// 避免仅换行差异被误判为需求基线漂移；换行以外的任何字节变化仍会被检出。
const sha = (abs) => crypto.createHash('sha256')
  .update(fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'))
  .digest('hex');

/** 只读基线：任何改动都必须走 CR（C-01 / C-19） */
const BASELINE_FILES = [
  'CLAUDE.md',
  'docs/PRD.md',
  'docs/UI设计规范.md',
  'docs/Typora功能清单.md',
  'docs/大模型开发契约.md',
  'docs/稳定性与内存优化方案.md',
  'scripts/check-gates.mjs',
  // CR-22 / D-22：判定状态、阈值与证据产生器同样不可被静默改写
  'docs/.gate-state.json',
  'docs/benchmarks/memory/budget.json',
  'scripts/collect-memory.mjs',
];

const REQUIRED_DOCS = [
  'CLAUDE.md',
  'docs/大模型开发契约.md',
  'docs/PRD.md',
  'docs/UI设计规范.md',
  'docs/Typora功能清单.md',
];

const STAGES = ['doc', '1', 'ui', 'ui-evidence', 'merge', 'security', 'stability', 'release'];

/** 每个门禁在哪些 stage 生效；其它 stage 输出 SKIP */
const GATE_STAGES = {
  'G-01': ['doc', '1', 'ui', 'ui-evidence', 'merge', 'security', 'stability', 'release'],
  'G-02': ['doc', '1', 'ui', 'ui-evidence', 'merge', 'security', 'stability', 'release'],
  'G-03': ['doc', '1', 'ui', 'ui-evidence', 'merge', 'security', 'stability', 'release'],
  'G-04': ['doc', 'merge', 'release'],
  'G-05': ['1', 'release'],
  'G-06': ['ui', 'ui-evidence', 'merge', 'release'],
  'G-07': ['ui-evidence', 'release'],
  'G-08': ['release'],
  'G-09': ['merge', 'release'],
  'G-10': ['merge', 'release'],
  'G-11': ['1', 'security', 'release'],
  'G-12': ['release'],
  // CR-09 / D-18：专项门禁只在 stability 与 release 生效，doc stage 输出 SKIP
  'G-13': ['stability', 'release'],
  'G-14': ['stability', 'release'],
  // CR-22 / D-22：契约 3.1 写明「合并与发版前」，merge stage 亦须判定
  'G-15': ['stability', 'merge', 'release'],
};

const args = process.argv.slice(2);
const stageArg = args.find((a) => a.startsWith('--stage='));
const stage = stageArg ? stageArg.split('=')[1] : 'doc';
const initBaseline = args.includes('--init-baseline');
const crArg = args.find((a) => a.startsWith('--cr='));
const crId = crArg ? crArg.split('=')[1] : null;
const showHelp = args.includes('--help') || args.includes('-h');
const HISTORY_PATH = path.join(GATES_DIR, 'baseline-history.jsonl');

if (showHelp) {
  console.log('用法: node scripts/check-gates.mjs [--stage=' + STAGES.join('|') + '] [--init-baseline --cr=CR-xx]');
  console.log('退出码: 0 PASS / 1 FAIL / 2 BLOCK / 3 脚本自身错误');
  console.log('重取基线须带 --cr=CR-xx，且该编号已在 docs/PRD.md 0.4 变更记录登记。');
  process.exit(0);
}

if (!STAGES.includes(stage)) {
  console.error('未知 stage: ' + stage + '，合法值: ' + STAGES.join(', '));
  process.exit(3);
}

// ---------------------------------------------------------------- baseline

if (initBaseline) {
  // CR-22 / RC-07：信任锚＝CI 环境变量 + 受保护分支。CI 上只允许判定、不允许更新 hash，
  // 基线重取必须在本地经 CR 审查后由人类提交；脚本在 CI 直接拒绝重取，防止流水线自改写基线。
  const inCI = process.env.CI === 'true' || process.env.CI === '1' || process.env.GITHUB_ACTIONS === 'true';
  if (inCI) {
    console.error('拒绝在 CI 上重取基线：基线重取须在本地经 CR 审查后提交；CI 只执行判定，不更新 hash（RC-07）。');
    process.exit(3);
  }
  // CR-22 / D-22：无授权重取基线等同于官方后门，必须拒绝
  if (!crId || !/^CR-\d{2,3}$/.test(crId)) {
    console.error('拒绝生成基线：必须提供 --cr=CR-xx（如 --cr=CR-22），见契约 7.3 第 5 步。');
    process.exit(3);
  }
  const prdText = read(P('docs/PRD.md')) || '';
  const i04 = prdText.indexOf('### 0.4');
  const i05 = prdText.indexOf('### 0.5');
  const section04 = i04 >= 0 ? prdText.slice(i04, i05 > i04 ? i05 : undefined) : '';
  if (!section04.includes(crId)) {
    console.error('拒绝生成基线：' + crId + ' 未在 docs/PRD.md 0.4 变更记录登记；先完成 CR 六步的第 1～4 步。');
    process.exit(3);
  }

  const files = {};
  const missing = [];
  for (const f of BASELINE_FILES) {
    const abs = P(f);
    if (!fs.existsSync(abs)) missing.push(f);
    else files[f] = sha(abs);
  }
  if (missing.length) {
    console.error('无法生成基线，以下文件缺失: ' + missing.join(', '));
    process.exit(3);
  }
  fs.mkdirSync(GATES_DIR, { recursive: true });
  const payload = {
    schema: 'xinfeimd.gate-baseline/1',
    note: '只读基线。改动其中任一文件须先走 CR 变更评估（docs/大模型开发契约.md 7.3）',
    cr: crId,
    generated_at: new Date().toISOString(),
    files,
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  // append-only 审计：actor 按脚本声明值记录，不伪称人工批准，不覆盖历史行
  const prevLines = fs.existsSync(HISTORY_PATH)
    ? (read(HISTORY_PATH) || '').trim().split('\n').filter(Boolean).length : 0;
  const entry = {
    sequence: prevLines + 1,
    cr: crId,
    actor: 'agent',
    generated_at: payload.generated_at,
    file_count: Object.keys(files).length,
    file_hashes: files,
  };
  fs.appendFileSync(HISTORY_PATH, JSON.stringify(entry) + '\n', 'utf8');

  console.log('基线已生成: ' + rel(BASELINE_PATH) + '（' + Object.keys(files).length + ' 个文件，' + crId + '）');
  console.log('审计已追加: ' + rel(HISTORY_PATH) + ' 第 ' + entry.sequence + ' 行');
  process.exit(0);
}

// ---------------------------------------------------------------- helpers

const results = [];
const ok = (id, name, detail, evidence) => results.push({ id, name, status: 'PASS', detail, evidence, gate: id });
const fail = (id, name, detail, evidence) => results.push({ id, name, status: 'FAIL', detail, evidence, gate: id });
const block = (id, name, detail, evidence) => results.push({ id, name, status: 'BLOCK', detail, evidence, gate: id });
const skip = (id, name, reason) => results.push({ id, name, status: 'SKIP', detail: reason, evidence: null, gate: id });

const applicable = (id) => GATE_STAGES[id].includes(stage);

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walkRec = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === 'target' || e.name === 'dist') continue;
        walkRec(full);
      } else if (exts.some((x) => e.name.endsWith(x))) {
        out.push(full);
      }
    }
  };
  walkRec(dir);
  return out;
}

/** 检查一组编号是否从 1 连续到 max，返回缺失/重复描述 */
function continuous(set, max) {
  const missing = [];
  for (let i = 1; i <= max; i++) if (!set.has(i)) missing.push(i);
  return missing.length ? '缺号: ' + missing.join(', ') : '连续 1-' + max;
}

const numbersIn = (text, re) => {
  const set = new Set();
  let m;
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  while ((m = r.exec(text)) !== null) set.add(Number(m[1]));
  return set;
};

// ---------------------------------------------------------------- G-01 加载门禁

{
  const id = 'G-01';
  const name = '文档加载完整性';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const missing = REQUIRED_DOCS.filter((f) => !fs.existsSync(P(f)));
    const claude = read(P('CLAUDE.md')) || '';
    const links = claude.includes('大模型开发契约') && claude.includes('pnpm gates');
    const versions = REQUIRED_DOCS.filter((f) => f.endsWith('.md')).every((f) => {
      const t = read(P(f)) || '';
      return /文档版本|v\d+\.\d+/.test(t);
    });
    if (missing.length) fail(id, name, '缺失: ' + missing.join(', '), 'docs/大模型开发契约.md 1.1');
    else if (!links) fail(id, name, 'CLAUDE.md 未指向契约与门禁命令', 'CLAUDE.md');
    else if (!versions) fail(id, name, '存在无法解析版本号的需求文档', null);
    else ok(id, name, REQUIRED_DOCS.length + ' 份基线文档齐全，入口引用有效', rel(REPORT_PATH));
  }
}

// ---------------------------------------------------------------- G-02 基线未漂移

let baselineDrift = [];
{
  const id = 'G-02';
  const name = '需求基线未漂移';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const raw = read(BASELINE_PATH);
    if (!raw) {
      fail(id, name, 'docs/.gate-baseline.json 不存在，须走完 CR 六步后运行 node scripts/check-gates.mjs --init-baseline --cr=CR-xx', rel(BASELINE_PATH));
    } else {
      let baseline;
      try { baseline = JSON.parse(raw); }
      catch { baseline = { files: {} }; fail(id, name, '基线文件 JSON 解析失败', rel(BASELINE_PATH)); }
      for (const [f, expected] of Object.entries(baseline.files || {})) {
        const abs = P(f);
        if (!fs.existsSync(abs)) baselineDrift.push(f + ' (已删除)');
        else if (sha(abs) !== expected) baselineDrift.push(f);
      }
      if (baselineDrift.length) {
        fail(id, name, '未授权改动: ' + baselineDrift.join(', ') + '；须提供 CR-xx 编号并走 7.3 流程', rel(BASELINE_PATH));
      } else {
        // CR-22 / D-22：基线重取必须能在 append-only 审计中找到对应记录，
        // 防止「改基线 → 无痕重取」；审计缺失或记录不符一律判 FAIL。
        const historyRaw = read(HISTORY_PATH);
        let auditReason = '';
        if (!historyRaw) {
          auditReason = 'baseline-history.jsonl 缺失，基线重取无审计留痕';
        } else {
          const entries = historyRaw.trim().split('\n').filter(Boolean)
            .map((l) => { try { return JSON.parse(l); } catch { return null; } });
          const match = entries.find((e) => e && e.cr === baseline.cr && e.generated_at === baseline.generated_at);
          if (!match) auditReason = '基线 cr=' + String(baseline.cr) + ' 在审计日志中无对应记录';
          else if (JSON.stringify(match.file_hashes) !== JSON.stringify(baseline.files)) {
            auditReason = '审计记录的 file_hashes 与当前基线不一致';
          }
        }
        if (auditReason) fail(id, name, auditReason, rel(HISTORY_PATH));
        else ok(id, name, Object.keys(baseline.files || {}).length + ' 个基线文件 hash 全部一致，重取审计可追溯', rel(BASELINE_PATH));
      }
    }
  }
}

// ---------------------------------------------------------------- G-03 编号完整性

const numbering = {};
{
  const id = 'G-03';
  const name = '编号连续性与条目数';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const prd = read(P('docs/PRD.md')) || '';
    const ui = read(P('docs/UI设计规范.md')) || '';
    const contract = read(P('docs/大模型开发契约.md')) || '';
    const problems = [];

    const fSet = numbersIn(prd, /^#### F-(\d+)/m);
    const mSet = numbersIn(prd, /^#### M-(\d+)/m);
    const cSet = numbersIn(contract, /^\| C-(\d{2}) \|/m);
    const gSet = numbersIn(contract, /^\| G-(\d{2}) \|/m);
    const kSet = numbersIn(ui, /^\| UI-K(\d{2}) \|/m);
    const apSet = numbersIn(ui, /^\| AP-(\d{2}) \|/m);

    // CR-56 / D-56：状态列同时承载「条目存在」与「验收关闭」两种语义。
    // 原实现以「含 ☐ 的行」计数校验 61 条清单，与 G-08 的「含 ☑ 的行」计数方向相反，
    // 逐条打勾必然使本门禁变红（实测 61 → 47，两条门禁互斥）。
    // 修正：条目计数不区分标记，改为锚定行尾状态单元格（`| ☐ |` / `| ☑ |`）——
    // 既排除第 5.2 节校准表里同样以 `| UI-xxx |` 开头的非条目行，又比原实现更严：
    // 一行内出现两个状态标记即判非法，防止「☐ ☑ 并存」糊弄判定。
    const uiRows = [...ui.matchAll(/^\| (UI-([LHTSCWF])(\d{2})) \|.*\| (☐|☑) \|\s*$/gm)];
    const uiGroups = { L: 0, H: 0, T: 0, S: 0, C: 0, W: 0, F: 0 };
    const seenUi = new Set();
    const dupUi = [];
    const multiMark = [];
    for (const row of uiRows) {
      if (seenUi.has(row[1])) dupUi.push(row[1]);
      seenUi.add(row[1]);
      uiGroups[row[2]] += 1;
      if ((row[0].match(/[☐☑]/g) || []).length !== 1) multiMark.push(row[1]);
    }
    const uiTotal = uiRows.length;
    if (dupUi.length) problems.push('UI 条目重复: ' + [...new Set(dupUi)].slice(0, 4).join(','));
    if (multiMark.length) problems.push('UI 状态标记非唯一: ' + multiMark.slice(0, 4).join(','));

    const checks = [
      ['F 卡', fSet, 31], ['M 机制', mSet, 10], ['C 约束', cSet, 22],
      ['G 门禁', gSet, 15], ['UI-K 硬约束', kSet, 12], ['AP 反模式', apSet, 16],
    ];
    for (const [label, set, max] of checks) {
      const desc = continuous(set, max);
      numbering[label] = { count: set.size, expected: max, check: desc };
      if (set.size !== max || desc !== '连续 1-' + max) problems.push(label + ': ' + set.size + '/' + max + '，' + desc);
    }
    const expectGroups = { L: 8, H: 6, T: 10, S: 8, C: 9, W: 10, F: 10 };
    numbering['UI 要求'] = { count: uiTotal, expected: 61, groups: uiGroups };
    if (uiTotal !== 61) problems.push('UI 要求: ' + uiTotal + '/61');
    for (const [g, n] of Object.entries(expectGroups)) {
      if (uiGroups[g] !== n) problems.push('UI-' + g + ': ' + uiGroups[g] + '/' + n);
    }

    const acceptSection = prd.split('## 10. 全局验收标准')[1]?.split(/\n---/)[0] || '';
    const acceptNums = numbersIn(acceptSection, /^(\d+)\. /m);
    numbering['全局验收'] = { count: acceptNums.size, expected: 11 };
    if (acceptNums.size !== 11) problems.push('全局验收: ' + acceptNums.size + '/11');

    if (problems.length) fail(id, name, problems.join('；'), 'docs/大模型开发契约.md 第 8 章');
    else ok(id, name, '31 F / 10 M / 61 UI(8-6-10-8-9-10-10) / 12 UI-K / 16 AP / 22 C / 15 G / 11 验收', rel(REPORT_PATH));
  }
}

// ---------------------------------------------------------------- G-04 表述合规

const wording = { hits: [], exempted: 0 };
{
  const id = 'G-04';
  const name = '表述合规（禁用词 / 四态标记）';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const banned = ['简洁', '美观', '现代', '高级感', '舒适', '协调', '有质感', '清爽', '大气', '精致', '统一感', '视觉冲击力', '符合直觉', '易用', '手感好', '大气留白'];
    const exempt = ['禁用词', '不得作为', '禁止使用', '必须替换为', 'AP-16', 'C-08', '词表', '引用词表名', '反模式'];
    const files = [...walk(DOCS, ['.md']).map((f) => ({ f, t: read(f) || '' })), { f: P('CLAUDE.md'), t: read(P('CLAUDE.md')) || '' }];
    for (const { f, t } of files) {
      t.split('\n').forEach((line, i) => {
        if (exempt.some((e) => line.includes(e))) { wording.exempted += 1; return; }
        for (const w of banned) {
          if (line.includes(w) && /要求|验收|结论|通过|签字|标准|判定/.test(line)) {
            wording.hits.push(rel(f) + ':' + (i + 1) + ' 「' + w + '」');
          }
        }
      });
    }
    const ui = read(P('docs/UI设计规范.md')) || '';
    // CR-06：只判定第 2 章要求条目行。第 5 章标题「把 [目标] 变成 [已校准]」是流程说明，不是条目。
    // 阈值未放宽：条目误标 [已校准] 仍判 FAIL；禁用词仍 0 容忍。
    const requirementRows = ui.match(/^\| UI-[LHTSCWF]\d{2} \|.*$/gm) || [];
    const misusedRows = requirementRows.filter((r) => /已校准/.test(r));
    wording.requirement_rows_checked = requirementRows.length;
    if (wording.hits.length) fail(id, name, '禁用词命中 ' + wording.hits.length + ' 处: ' + wording.hits.slice(0, 8).join('；'), 'docs/UI设计规范.md 0.3');
    else if (misusedRows.length) fail(id, name, 'UI 要求条目误标 [已校准] ' + misusedRows.length + ' 行（校准证据未入库）', 'docs/UI设计规范.md 第 2 章');
    else ok(id, name, '禁用词命中 0（已豁免词表定义行 ' + wording.exempted + ' 行），四态标记无误用', rel(REPORT_PATH));
  }
}

// ---------------------------------------------------------------- G-05 阶段闸门

{
  const id = 'G-05';
  const name = '阶段 0 退出闸门（D-4）';
  if (!applicable(id)) skip(id, name, '未到适用阶段（本 stage 不校验阶段 0 闸门）');
  else {
    const raw = read(STATE_PATH);
    let state = {};
    try { state = raw ? JSON.parse(raw) : {}; } catch { state = {}; }
    const approved = state.stage0?.exit === 'approved' && !!state.stage0?.approver;
    const s0Files = fs.existsSync(P('docs/evidence'))
      ? fs.readdirSync(P('docs/evidence')).filter((f) => /^S0-\d+\.md$/.test(f)) : [];
    if (!approved) {
      block(id, name, 'stage0.exit 未由人类批准（当前 ' + (state.stage0?.exit || 'pending') + '）；R3 与 S0-1～S0-9 结论未齐，禁止启动阶段 1 全量开发', rel(STATE_PATH));
    } else if (s0Files.length < 9) {
      block(id, name, 'S0 结论文件 ' + s0Files.length + '/9', 'docs/evidence/');
    } else ok(id, name, '闸门已放行，S0 结论齐备', rel(STATE_PATH));
  }
}

// ---------------------------------------------------------------- G-06 UI token

const uiTokens = { nakedColors: [], offScale: [], specMissing: [], extra: [] };
{
  const id = 'G-06';
  const name = 'UI token 单一事实源';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const tokenFile = P('src/styles/tokens.css');
    const ui = read(P('docs/UI设计规范.md')) || '';
    const tokenSrc = read(tokenFile) || '';
    const scale = new Set([0, 4, 8, 12, 16, 24, 32, 48, 64]);

    const files = walk(SRC, ['.css', '.vue']).filter((f) => path.resolve(f) !== path.resolve(tokenFile));
    for (const f of files) {
      const text = read(f) || '';
      text.split('\n').forEach((line, i) => {
        if (/^\s*(\/\*|\*|\/\/)/.test(line)) return;
        const color = line.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\s*\(/);
        if (color) uiTokens.nakedColors.push(rel(f) + ':' + (i + 1) + ' ' + color[0]);
        const spacing = line.matchAll(/(?:padding|margin|gap)(?:-[\w-]+)?\s*:\s*([^;]*)/g);
        for (const m of spacing) {
          for (const px of m[1].matchAll(/(\d+(?:\.\d+)?)px/g)) {
            if (!scale.has(Number(px[1]))) uiTokens.offScale.push(rel(f) + ':' + (i + 1) + ' ' + px[0]);
          }
        }
      });
    }

    const specSection = (ui.split('## 1. Design Token')[1] || '').split('## 2. 七维度')[0] || '';
    const specTokens = new Set([...specSection.matchAll(/`--([\w-]+)`/g)].map((m) => '--' + m[1]));
    const implTokens = new Set([...tokenSrc.matchAll(/--([\w-]+)\s*:/g)].map((m) => '--' + m[1]));
    // 规范中的刻度约定、对比度阈值与通配符组不是 CSS 变量
    const nonCss = new Set(['--sp-scale', '--contrast-body-min', '--code-hl-*']);
    uiTokens.specMissing = [...specTokens].filter((t) => !implTokens.has(t) && !nonCss.has(t) && !t.includes('*'));
    uiTokens.extra = [...implTokens].filter((t) => /^--code-hl-/.test(t) || t === '--radius-code');

    const problems = [];
    if (uiTokens.nakedColors.length) problems.push('裸色值 ' + uiTokens.nakedColors.length + ' 处（例: ' + uiTokens.nakedColors[0] + '）');
    if (uiTokens.offScale.length) problems.push('非刻度间距 ' + uiTokens.offScale.length + ' 处（例: ' + uiTokens.offScale[0] + '）');
    if (uiTokens.specMissing.length) problems.push('规范有而 tokens.css 缺: ' + uiTokens.specMissing.join(', '));
    if (problems.length) fail(id, name, problems.join('；') + (uiTokens.extra.length ? '；实现侧额外变量 ' + uiTokens.extra.length + ' 个（WARN，不阻断）' : ''), 'src/styles/tokens.css');
    else ok(id, name, '裸值 0、非刻度间距 0、token 名一致', rel(REPORT_PATH));
  }
}

// ---------------------------------------------------------------- G-07 UI 证据链

{
  const id = 'G-07';
  const name = 'UI 证据链完整性';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const dir = P('docs/benchmarks/ui-contrast');
    const needed = ['sample.md', 'computed-styles.json', 'dom-metrics.json'];
    const missing = needed.filter((n) => !fs.existsSync(path.join(dir, n)));
    if (missing.length) fail(id, name, '缺 ' + missing.join(', ') + '；61 条当前 0 条可打勾（审查报告 RC-04，归入 S0-1）', rel(path.join(dir, 'computed-styles.json')));
    else {
      const required = ['gate_id', 'requirement_id', 'verdict', 'measured', 'threshold', 'environment', 'command', 'produced_at', 'producer', 'evidence_files'];
      const bad = [];
      for (const n of ['computed-styles.json', 'dom-metrics.json']) {
        try {
          const j = JSON.parse(read(path.join(dir, n)));
          const rows = Array.isArray(j) ? j : j.records || [];
          for (const r of rows) {
            for (const k of required) if (!(k in r)) bad.push(n + ' 缺 ' + k);
            if (r.verdict === 'pass' && (!r.measured || !r.threshold || !r.evidence_files?.length)) bad.push(n + ' verdict=pass 但缺 measured/threshold/evidence_files');
          }
        } catch { bad.push(n + ' JSON 解析失败'); }
      }
      if (bad.length) fail(id, name, bad.slice(0, 6).join('；'), rel(path.join(dir, 'computed-styles.json')));
      else ok(id, name, '样张与度量 JSON 字段齐全', rel(dir));
    }
  }
}

// ---------------------------------------------------------------- G-08 UI 全量门禁

{
  const id = 'G-08';
  const name = 'UI 61 条 + 12 硬约束 + 16 反模式';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const ui = read(P('docs/UI设计规范.md')) || '';
    const checked = (ui.match(/^\| UI-[LHTSCWFK]\d{2} \|.*☑/gm) || []).length;
    const exceptionsPath = P('docs/evidence/ui-exceptions.md');
    const excText = read(exceptionsPath) || '';
    const excCount = (excText.match(/^\| .*\|\s*已确认/gm) || []).length;
    const problems = [];
    if (checked < 73) problems.push('打勾 ' + checked + '/73');
    if (excCount > 6) problems.push('例外 ' + excCount + ' 条 > 上限 6');
    // CR-22 / D-22：PRD 第 10 章验收第 3 条要求 AP-01～AP-16 全部排除，原脚本未判定
    const apText = read(P('docs', 'evidence', 'ap-exclusions.md')) || '';
    const apMissing = [];
    for (let i = 1; i <= 16; i += 1) {
      const key = 'AP-' + String(i).padStart(2, '0');
      if (!apText.includes(key)) apMissing.push(key);
    }
    if (!apText) problems.push('ap-exclusions.md 缺失，16 条反模式无排除记录');
    else if (apMissing.length) problems.push('AP 排除记录缺 ' + apMissing.length + ' 条: ' + apMissing.slice(0, 4).join(','));
    if (problems.length) block(id, name, problems.join('；') + '；发布验收不得开始', 'docs/benchmarks/ui-contrast/');
    else ok(id, name, '73 条全关闭、AP-16 逐条排除、例外 ' + excCount + '/6', rel(exceptionsPath));
  }
}

// ---------------------------------------------------------------- G-09 Round-Trip

{
  const id = 'G-09';
  const name = 'Round-Trip 100+ 样本';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const dir = P('tests/roundtrip');
    const samples = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')) : [];
    const report = read(path.join(dir, 'report.json'));
    let failures = null;
    try { failures = report ? JSON.parse(report).failures : null; } catch { failures = 'parse-error'; }
    if (samples.length < 100) fail(id, name, '样本 ' + samples.length + '/100', 'tests/roundtrip/report.json');
    else if (failures !== 0) fail(id, name, 'report.json failures=' + failures, 'tests/roundtrip/report.json');
    else ok(id, name, samples.length + ' 样本全绿', 'tests/roundtrip/report.json');
  }
}

// ---------------------------------------------------------------- G-10 构建证据

{
  const id = 'G-10';
  const name = '构建与真实窗口证据';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const evDir = P('docs/evidence');
    const builds = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter((f) => /^build-.*\.txt$/.test(f)) : [];
    const latest = builds.sort().pop();
    const content = latest ? read(path.join(evDir, latest)) || '' : '';
    const shots = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter((f) => /window-.*\.png$/.test(f)) : [];
    if (!content.includes('BUILD_OK')) fail(id, name, '缺含 BUILD_OK 的构建证据（CI 执行 pnpm build / pnpm tauri build 后写入 docs/evidence/build-*.txt）', 'docs/evidence/');
    else if (!shots.length) fail(id, name, '缺真实 Tauri 窗口截图 window-*.png', 'docs/evidence/');
    else ok(id, name, '构建证据 ' + latest + ' + 窗口截图 ' + shots.length + ' 张', rel(evDir));
  }
}

// ---------------------------------------------------------------- G-11 安全基线

{
  const id = 'G-11';
  const name = '安全与 Release 基线';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const problems = [];
    let conf = null;
    try { conf = JSON.parse(read(P('src-tauri/tauri.conf.json')) || '{}'); } catch { problems.push('tauri.conf.json 解析失败'); }
    if (conf && (conf.app?.security?.csp === null || conf.app?.security?.csp === undefined)) problems.push('csp 为 null / 未配置');
    const cargo = read(P('src-tauri/Cargo.toml')) || '';
    if (!cargo.includes('[profile.release]')) problems.push('Cargo.toml 缺 [profile.release]');
    if (!fs.existsSync(P('src-tauri/capabilities/default.json'))) problems.push('capabilities/default.json 缺失');
    if (problems.length) fail(id, name, problems.join('；'), 'src-tauri/tauri.conf.json');
    else ok(id, name, 'csp / capabilities / Release 配置齐备', 'src-tauri/');
  }
}

// ------------------------------------------------- G-13 稳定性机制与注入演练（CR-09）

{
  const id = 'G-13';
  const name = '稳定性机制与注入演练';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const plan = read(P('docs/稳定性与内存优化方案.md')) || '';
    const problems = [];
    const sections = [
      '## 2. 稳定性目标', '## 3. 故障域', '## 4. 数据不丢', '## 5. 崩溃恢复',
      '## 6. 内存预算制', '## 7. 生命周期台账', '## 8. 方案对比与选型',
      '## 9. M-1～M-10', '## 10. 采集',
    ];
    if (!plan) problems.push('稳定性与内存优化方案.md 缺失');
    else {
      const missingSections = sections.filter((s) => !plan.includes(s));
      if (missingSections.length) problems.push('方案必备章节缺 ' + missingSections.length + ' 处');
      const fdRows = (plan.match(/^\| FD-\d{2} \|/gm) || []).length;
      const sRows = (plan.match(/^\| S-\d{2} \|/gm) || []).length;
      if (fdRows !== 8) problems.push('FD 故障域 ' + fdRows + '/8');
      if (sRows !== 8) problems.push('S 演练定义 ' + sRows + '/8');
    }
    // CR-22 / D-22：统一适用契约 4.2 十字段，禁止 agent 自证与手写空证据
    const EVIDENCE_FIELDS = [
      'gate_id', 'requirement_id', 'verdict', 'measured', 'threshold',
      'environment', 'command', 'produced_at', 'producer', 'evidence_files',
    ];
    const nonEmpty = (v) => v !== null && v !== undefined && v !== ''
      && (typeof v !== 'object' || (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0));
    const evDir = P('docs', 'evidence', 'stability');
    /* CR-110：方案里已书面判 N/A 且带 CR 编号的演练项免交证据文件（如 S-07 按 CR-65：
       V1.0 不含虚拟滚动，R3 组合冲突不成立）。只认「该行含 N/A（CR-xx）」的书面结论，
       空备注/口头豁免一律不认；其余缺失仍按原判据判失败。 */
    const naExempt = [];
    const isNotApplicable = (key) => new RegExp('^\\| ' + key + ' \\|.*N/A（CR-\\d+）', 'm').test(plan);
    for (let i = 1; i <= 8; i += 1) {
      const key = 'S-' + String(i).padStart(2, '0');
      const f = path.join(evDir, key + '.json');
      if (!fs.existsSync(f)) {
        if (isNotApplicable(key)) { naExempt.push(key); continue; }
        problems.push(key + ' 证据缺失');
        continue;
      }
      let ev;
      try { ev = JSON.parse(read(f)); }
      catch { problems.push(key + ' JSON 解析失败'); continue; }
      const missingFields = EVIDENCE_FIELDS.filter((k) => !(k in ev) || ev[k] === null || ev[k] === undefined || ev[k] === '');
      if (missingFields.length) problems.push(key + ' 缺字段 ' + missingFields.join('/'));
      if (ev.verdict !== 'pass') problems.push(key + ' verdict≠pass');
      if (!['ci', 'human'].includes(ev.producer)) {
        problems.push(key + ' producer=' + String(ev.producer) + '，须 ci/human（禁止 agent 自证）');
      }
      for (const k of ['measured', 'threshold', 'evidence_files']) {
        if (!nonEmpty(ev[k])) problems.push(key + ' ' + k + ' 为空');
      }
      if (Array.isArray(ev.evidence_files)) {
        for (const ef of ev.evidence_files) {
          if (typeof ef !== 'string' || !fs.existsSync(P(ef))) { problems.push(key + ' 证据文件不存在: ' + String(ef)); break; }
        }
      }
    }
    if (!fs.existsSync(path.join(evDir, 'recovery.log'))) problems.push('recovery.log 缺失');
    if (problems.length) fail(id, name, problems.slice(0, 10).join('；') + (problems.length > 10 ? '；…共 ' + problems.length + ' 项' : ''), 'docs/evidence/stability/');
    else ok(id, name, '方案章节齐备、FD/S 编号连续、S-01～S-08 十字段证据齐备且 producer=ci/human'
      + (naExempt.length ? '；N/A 免交 ' + naExempt.join('/') : ''), 'docs/evidence/stability/');
  }
}

// ------------------------------------------- G-14 内存预算与生命周期台账（CR-09）

{
  const id = 'G-14';
  const name = '内存预算与生命周期台账';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const problems = [];
    const raw = read(P('docs', 'benchmarks', 'memory', 'budget.json'));
    if (!raw) problems.push('budget.json 缺失');
    else {
      let b;
      try { b = JSON.parse(raw); }
      catch { problems.push('budget.json JSON 解析失败'); }
      if (b) {
        if (b.schema !== 'xinfeimd.memory-budget/1') problems.push('schema 不符');
        if (!['target', 'calibrated'].includes(b.status)) problems.push('status 非法');
        if (b.status === 'target' && b.calibrated_at !== null && b.calibrated_at !== undefined) {
          problems.push('status=target 却填 calibrated_at（R20 防伪造校准）');
        }
        if (b.status === 'calibrated' && !b.calibrated_at) problems.push('status=calibrated 缺 calibrated_at');
        if (b.unit !== 'MB') problems.push('unit 非 MB');
        if (!String(b.measurement || '').includes('工作集')) problems.push('measurement 口径未对齐 6.1');
        for (const [key, expected] of [['idle', 150], ['large_doc', 300]]) {
          const s = b.baselines?.[key];
          if (!s) { problems.push(key + ' 预算缺失'); continue; }
          if (s.limit !== expected) problems.push(key + ' limit=' + s.limit + '，应为 ' + expected);
          const vals = Object.values(s.modules || {});
          if (!vals.length || vals.some((n) => typeof n !== 'number')) problems.push(key + ' modules 非数值');
          else {
            const sum = vals.reduce((a, n) => a + n, 0);
            if (sum > s.limit) problems.push(key + ' 模块合计 ' + sum + ' > ' + s.limit);
          }
        }
        if (b.tolerance_pct !== 10) problems.push('tolerance_pct 应为 10（6.3）');
        const need = Array.from({ length: 10 }, (_, i) => 'M-' + (i + 1));
        const missingM = need.filter((m) => !(b.linked_mechanisms || []).includes(m));
        if (missingM.length) problems.push('M 机制映射缺 ' + missingM.join(','));
        if (!b.evidence) problems.push('evidence 字段缺失');
      }
    }
    const lc = read(P('src', 'core', 'lifecycle.ts')) || '';
    if (!lc) problems.push('src/core/lifecycle.ts 未实现');
    else {
      for (const fn of ['register', 'dispose', 'exportLedger']) {
        if (!lc.includes(fn)) problems.push('lifecycle.ts 缺导出 ' + fn);
      }
    }
    // CR-22 / D-22：契约 4.2 要求台账 remaining=0，原脚本未判定
    const ledgerPath = P('docs', 'evidence', 'stability', 'lifecycle-ledger.json');
    const ledgerRaw = read(ledgerPath);
    if (!ledgerRaw) problems.push('lifecycle-ledger.json 缺失（台账快照）');
    else {
      try {
        const ledger = JSON.parse(ledgerRaw);
        if (ledger.remaining !== 0) problems.push('生命周期台账 remaining=' + String(ledger.remaining) + '，应为 0');
      } catch { problems.push('lifecycle-ledger.json JSON 解析失败'); }
    }
    if (problems.length) fail(id, name, problems.join('；'), 'docs/benchmarks/memory/budget.json');
    else ok(id, name, '预算字段/合计/映射齐备，三接口存在且台账 remaining=0', 'docs/benchmarks/memory/budget.json');
  }
}

// --------------------------------------------- G-15 采集与性能回归（CR-09）

{
  const id = 'G-15';
  const name = '内存采集与性能回归';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const problems = [];
    const collector = read(P('scripts', 'collect-memory.mjs')) || '';
    if (!collector) problems.push('collect-memory.mjs 缺失');
    else if (!collector.includes('no_process')) problems.push('采集脚本缺 no_process 分支（禁止把 0 当测量值）');

    // CR-22 / D-22：阈值只取 budget.json（已纳入 G-02 hash 基线），
    // 不采信采集报告自带的 budget_limit_mb，防止改证据绕过超预算判定。
    const budgetRaw = read(P('docs', 'benchmarks', 'memory', 'budget.json'));
    let tolerance = 10;
    const budgetLimits = { idle: null, large_doc: null };
    try {
      const b = JSON.parse(budgetRaw);
      tolerance = b.tolerance_pct ?? 10;
      budgetLimits.idle = b.baselines?.idle?.limit ?? null;
      budgetLimits.large_doc = b.baselines?.large_doc?.limit ?? null;
    } catch { /* G-14 已报 */ }
    if (tolerance !== 10) problems.push('tolerance_pct=' + tolerance + '，应为 10（6.3）');
    for (const key of ['idle', 'large_doc']) {
      if (typeof budgetLimits[key] !== 'number') problems.push('budget.json 缺 ' + key + '.limit');
    }

    const dir = P('docs', 'benchmarks', 'memory');
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^run-.*\.json$/.test(f)) : [];
    const valid = { idle: [], large_doc: [] };
    let skipped = 0;
    for (const f of files) {
      let s;
      try { s = JSON.parse(read(path.join(dir, f))); }
      catch { problems.push(f + ' JSON 解析失败'); continue; }
      if (s.status !== 'ok' || typeof s.measured_mb !== 'number' || !Number.isFinite(s.measured_mb)) { skipped += 1; continue; }
      if (valid[s.scenario]) valid[s.scenario].push({ t: s.produced_at, mb: s.measured_mb });
    }
    if (!files.length) problems.push('无 run-*.json 采集报告');
    else if (skipped) problems.push(skipped + ' 份报告为 no_process / collect_error，不计入有效样本');
    for (const key of ['idle', 'large_doc']) {
      const arr = valid[key].sort((a, b) => String(a.t).localeCompare(String(b.t)));
      if (!arr.length) { problems.push(key + ' 无有效实测样本'); continue; }
      const last = arr[arr.length - 1];
      const limit = budgetLimits[key];
      if (typeof limit === 'number' && last.mb > limit * (1 + tolerance / 100)) {
        problems.push(key + ' 实测 ' + last.mb + ' MB 超预算 ' + limit + ' MB');
      }
      if (arr.length >= 2) {
        const prev = arr[arr.length - 2].mb;
        const cur = last.mb;
        if (prev > 0 && (cur - prev) / prev * 100 > tolerance) {
          problems.push(key + ' 较上一基线劣化 >' + tolerance + '%（6.3 阻断）');
        }
      }
    }
    if (problems.length) fail(id, name, problems.join('；'), 'docs/benchmarks/memory/');
    else ok(id, name, '两态均有有效实测、未超预算、劣化 ≤' + tolerance + '%', 'docs/benchmarks/memory/');
  }
}

// ---------------------------------------------------------------- G-12 发布门禁

{
  const id = 'G-12';
  const name = 'V1.0 发布总闸';
  if (!applicable(id)) skip(id, name, '未到适用阶段');
  else {
    const prior = results.filter((r) => r.id !== id && r.status !== 'SKIP');
    const notPass = prior.filter((r) => r.status !== 'PASS').map((r) => r.id + '=' + r.status);
    const list = read(P('docs/Typora功能清单.md')) || '';
    // CR-08 / D-15：关闭标记只认表格最后一列（状态列）。功能名称里的
    // 「重新打开已关闭文件」(T-005) 等文字不得计为打勾证据。
    // 4 条「不复制」依 PRD 第 10 章验收第 3 条排除，不计入 100% 覆盖分母。
    const tRows = list.match(/^\| T-\d{3} \|.*$/gm) || [];
    const rows = tRows.length;
    const statusOf = (row) => (row.match(/\|([^|]*)\|\s*$/) || [, ''])[1];
    const closed = tRows.filter((r) => /(已关闭|☑)/.test(statusOf(r))).length;
    const exempt = tRows.filter((r) => /不复制/.test(statusOf(r))).length;
    const required = rows - exempt;
    const rc01 = fs.existsSync(P('docs/evidence/rc-01-confirmation.md'));
    const problems = [];
    if (notPass.length) problems.push('前置门禁未全绿: ' + notPass.join(', '));
    if (rows && closed < required) problems.push('功能清单关闭 ' + closed + '/' + required + '（不复制 ' + exempt + ' 条不计入分母）');
    if (!rc01) problems.push('RC-01 书面确认记录缺失');
    if (problems.length) block(id, name, problems.join('；') + '；不发版', 'docs/evidence/release-checklist.md');
    else ok(id, name, 'G-01～G-15 全绿、清单 ' + required + '/' + required + ' 关闭（不复制 ' + exempt + ' 条除外）、RC-01 已确认', 'docs/evidence/release-checklist.md');
  }
}

// ---------------------------------------------------------------- 输出

const summary = { PASS: 0, FAIL: 0, BLOCK: 0, SKIP: 0 };
for (const r of results) summary[r.status] += 1;

console.log('\n=== xinfeimd 门禁报告  stage=' + stage + '  ' + new Date().toISOString() + ' ===');
for (const r of results) {
  const tag = r.status.padEnd(5);
  console.log('[' + r.id + '] ' + tag + ' ' + r.name + (r.status === 'PASS' ? '' : '  ->  ' + r.detail));
}
console.log('\n汇总: PASS ' + summary.PASS + ' / FAIL ' + summary.FAIL + ' / BLOCK ' + summary.BLOCK + ' / SKIP ' + summary.SKIP);
console.log('退出码语义: 0 PASS / 1 FAIL / 2 BLOCK / 3 脚本自身错误');

const exitCode = summary.BLOCK > 0 ? 2 : summary.FAIL > 0 ? 1 : 0;

const report = {
  schema: 'xinfeimd.gate-run/1',
  stage,
  produced_at: new Date().toISOString(),
  producer: process.env.CI ? 'ci' : 'agent',
  exit_code: exitCode,
  summary,
  baseline_drift: baselineDrift,
  numbering,
  wording,
  ui_tokens: uiTokens,
  results,
};
try {
  fs.mkdirSync(GATES_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
  fs.writeFileSync(path.join(GATES_DIR, 'run-' + stamp + '.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('报告: ' + rel(REPORT_PATH));
} catch (e) {
  console.error('报告写入失败: ' + e.message);
  process.exit(3);
}

console.log('退出码: ' + exitCode);
process.exit(exitCode);
