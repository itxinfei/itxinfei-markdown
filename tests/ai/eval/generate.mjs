/**
 * F-28 / PRD 4.12：200 条中英混合虚构评测集生成器。
 *
 * 只生成虚构人物、虚构地点与虚构数字；不含真实个人信息。
 * 生成后 samples.jsonl 即固定，评测器只读不改；调整样本必须重跑本生成器并升 DATASET_VERSION。
 *
 * 覆盖：改写 34 / 翻译 32 / 摘要 34 / 续写 34 / 大纲 34 / 解释 32；中英各 100。
 * 每条样本带 anchors（必须保留的锚点）与结构断言，供 eval-ai.mjs 做可复算的代理评测。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname);
const OUT = path.join(DIR, "samples.jsonl");
const DATASET_VERSION = "1.0.1";

const TOPICS = [
  {
    key: "garden", zh: "社区花园", en: "community garden",
    zhPerson: "林舟", enPerson: "Lin Zhou", zhPlace: "青岚市", enPlace: "Qinglan",
    zhDetail: "把废弃空地改成共享菜园，居民按周轮值", enDetail: "turning a vacant lot into a shared vegetable garden with weekly resident shifts",
    zhUnit: "块试验田", enUnit: "pilot plots", year: 2024, n1: 18, n2: 260,
  },
  {
    key: "bus", zh: "夜间公交", en: "night bus",
    zhPerson: "周宁", enPerson: "Zhou Ning", zhPlace: "白沙镇", enPlace: "Baisha",
    zhDetail: "把末班车延到凌晨一点并增设三条接驳线", enDetail: "extending the last bus to 1 a.m. and adding three feeder routes",
    zhUnit: "条线路", enUnit: "routes", year: 2023, n1: 9, n2: 184,
  },
  {
    key: "radio", zh: "校园电台", en: "campus radio",
    zhPerson: "陈默", enPerson: "Chen Mo", zhPlace: "云溪区", enPlace: "Yunxi",
    zhDetail: "让学生用十分钟节目记录校园里的小事", enDetail: "letting students record small campus moments in ten-minute shows",
    zhUnit: "期节目", enUnit: "episodes", year: 2024, n1: 36, n2: 512,
  },
  {
    key: "books", zh: "旧书修复", en: "book repair",
    zhPerson: "苏禾", enPerson: "Su He", zhPlace: "南塘村", enPlace: "Nantang",
    zhDetail: "把受潮的旧书晾干、补页并重新编目", enDetail: "drying damp books, mending pages and recataloging them",
    zhUnit: "本旧书", enUnit: "old books", year: 2022, n1: 240, n2: 73,
  },
  {
    key: "wetland", zh: "湿地观测", en: "wetland survey",
    zhPerson: "罗川", enPerson: "Luo Chuan", zhPlace: "星港市", enPlace: "Xinggang",
    zhDetail: "每月记录水位、鸟种和芦苇高度", enDetail: "recording water level, bird species and reed height every month",
    zhUnit: "个观测点", enUnit: "survey points", year: 2024, n1: 12, n2: 96,
  },
  {
    key: "marathon", zh: "小城马拉松", en: "town marathon",
    zhPerson: "方知", enPerson: "Fang Zhi", zhPlace: "松岭县", enPlace: "Songling",
    zhDetail: "把赛道拆成五段并让居民报名补给站", enDetail: "splitting the course into five sections and letting residents staff aid stations",
    zhUnit: "段赛道", enUnit: "course sections", year: 2023, n1: 5, n2: 318,
  },
  {
    key: "dialect", zh: "方言档案", en: "dialect archive",
    zhPerson: "沈岸", enPerson: "Shen An", zhPlace: "澜川市", enPlace: "Lanchuan",
    zhDetail: "用问答录音保存老城区的日常用语", enDetail: "using interview recordings to preserve everyday phrases from the old town",
    zhUnit: "位讲述者", enUnit: "speakers", year: 2024, n1: 27, n2: 145,
  },
  {
    key: "kitchen", zh: "共享厨房", en: "shared kitchen",
    zhPerson: "许青", enPerson: "Xu Qing", zhPlace: "竹坞镇", enPlace: "Zhuwu",
    zhDetail: "提供按小时计费的灶台和食材暂存区", enDetail: "offering hourly stoves and a temporary food storage area",
    zhUnit: "个灶位", enUnit: "stoves", year: 2023, n1: 8, n2: 204,
  },
  {
    key: "solar", zh: "屋顶光伏", en: "rooftop solar",
    zhPerson: "唐未", enPerson: "Tang Wei", zhPlace: "澄湖市", enPlace: "Chenghu",
    zhDetail: "在十栋公共建筑屋顶装光伏并公开发电数据", enDetail: "installing solar panels on ten public roofs and publishing generation data",
    zhUnit: "栋建筑", enUnit: "buildings", year: 2024, n1: 10, n2: 365,
  },
  {
    key: "access", zh: "无障碍地图", en: "accessibility map",
    zhPerson: "顾南", enPerson: "Gu Nan", zhPlace: "北屿区", enPlace: "Beiyu",
    zhDetail: "标记坡道、电梯和宽门，每周人工复核", enDetail: "marking ramps, elevators and wide doors, with weekly manual checks",
    zhUnit: "个地点", enUnit: "locations", year: 2023, n1: 64, n2: 221,
  },
  {
    key: "clinic", zh: "乡镇诊所", en: "township clinic",
    zhPerson: "叶岚", enPerson: "Ye Lan", zhPlace: "岚山市", enPlace: "Lanshan",
    zhDetail: "把常见检验和慢病随访放到同一个窗口", enDetail: "combining routine tests and chronic-care follow-ups at one desk",
    zhUnit: "个窗口", enUnit: "desks", year: 2022, n1: 6, n2: 178,
  },
  {
    key: "wood", zh: "木工工坊", en: "woodworking workshop",
    zhPerson: "江平", enPerson: "Jiang Ping", zhPlace: "溪桥镇", enPlace: "Xiqiao",
    zhDetail: "开放周末工具区并请老木匠带徒", enDetail: "opening a weekend tool area and having veteran carpenters mentor apprentices",
    zhUnit: "个工位", enUnit: "workbenches", year: 2024, n1: 14, n2: 88,
  },
  {
    key: "river", zh: "河流监测", en: "river monitoring",
    zhPerson: "何川", enPerson: "He Chuan", zhPlace: "青岚市", enPlace: "Qinglan",
    zhDetail: "每周采样并公开氨氮和浊度", enDetail: "weekly sampling and publishing ammonia nitrogen and turbidity",
    zhUnit: "个采样点", enUnit: "sampling points", year: 2023, n1: 11, n2: 132,
  },
  {
    key: "theater", zh: "社区剧场", en: "community theater",
    zhPerson: "白露", enPerson: "Bai Lu", zhPlace: "白沙镇", enPlace: "Baisha",
    zhDetail: "把居民口述故事改成短剧并巡演", enDetail: "adapting residents' oral stories into short plays and touring them",
    zhUnit: "场演出", enUnit: "performances", year: 2024, n1: 22, n2: 410,
  },
  {
    key: "birds", zh: "候鸟保护", en: "bird conservation",
    zhPerson: "程野", enPerson: "Cheng Ye", zhPlace: "星港市", enPlace: "Xinggang",
    zhDetail: "在滩涂设静默区和志愿者巡护", enDetail: "setting quiet zones on mudflats and organizing volunteer patrols",
    zhUnit: "片滩涂", enUnit: "mudflat areas", year: 2022, n1: 7, n2: 156,
  },
  {
    key: "archive", zh: "数字档案", en: "digital archive",
    zhPerson: "陆遥", enPerson: "Lu Yao", zhPlace: "云溪区", enPlace: "Yunxi",
    zhDetail: "把纸质照片扫描、校对并加公开索引", enDetail: "scanning paper photos, proofreading them and adding public indexes",
    zhUnit: "张照片", enUnit: "photos", year: 2024, n1: 1800, n2: 92,
  },
  {
    key: "bike", zh: "自行车道", en: "bicycle lane",
    zhPerson: "韩松", enPerson: "Han Song", zhPlace: "南塘村", enPlace: "Nantang",
    zhDetail: "用彩色涂层分隔车道并增设两个维修点", enDetail: "using colored coating to separate lanes and adding two repair points",
    zhUnit: "公里车道", enUnit: "kilometers of lane", year: 2023, n1: 6, n2: 247,
  },
  {
    key: "food", zh: "食物银行", en: "food bank",
    zhPerson: "温然", enPerson: "Wen Ran", zhPlace: "松岭县", enPlace: "Songling",
    zhDetail: "回收商超临期食品并在三个点分发", enDetail: "collecting near-expiry food from stores and distributing it at three points",
    zhUnit: "个分发点", enUnit: "distribution points", year: 2024, n1: 3, n2: 129,
  },
  {
    key: "stars", zh: "天文夜校", en: "astronomy night school",
    zhPerson: "岑岭", enPerson: "Cen Ling", zhPlace: "澜川市", enPlace: "Lanchuan",
    zhDetail: "每月一次户外观星并教居民认星座", enDetail: "monthly outdoor stargazing sessions teaching residents constellations",
    zhUnit: "次课程", enUnit: "sessions", year: 2023, n1: 12, n2: 305,
  },
  {
    key: "sign", zh: "手语课堂", en: "sign language class",
    zhPerson: "宁可", enPerson: "Ning Ke", zhPlace: "竹坞镇", enPlace: "Zhuwu",
    zhDetail: "教基础手语并给公共服务窗口做提示卡", enDetail: "teaching basic sign language and making cue cards for public service desks",
    zhUnit: "名学员", enUnit: "learners", year: 2024, n1: 45, n2: 167,
  },
  {
    key: "tools", zh: "工具图书馆", en: "tool library",
    zhPerson: "石桥", enPerson: "Shi Qiao", zhPlace: "澄湖市", enPlace: "Chenghu",
    zhDetail: "出借电钻、梯子和测量仪并做安全说明", enDetail: "lending drills, ladders and measuring tools with safety briefings",
    zhUnit: "件工具", enUnit: "tools", year: 2023, n1: 58, n2: 233,
  },
  {
    key: "rain", zh: "雨水花园", en: "rain garden",
    zhPerson: "柳青", enPerson: "Liu Qing", zhPlace: "北屿区", enPlace: "Beiyu",
    zhDetail: "用浅洼和耐涝植物接住路面雨水", enDetail: "using shallow basins and flood-tolerant plants to capture street runoff",
    zhUnit: "处花园", enUnit: "gardens", year: 2024, n1: 9, n2: 141,
  },
  {
    key: "oral", zh: "口述历史", en: "oral history",
    zhPerson: "孟川", enPerson: "Meng Chuan", zhPlace: "岚山市", enPlace: "Lanshan",
    zhDetail: "采访老工人并整理成可检索的文字稿", enDetail: "interviewing retired workers and organizing searchable transcripts",
    zhUnit: "位受访者", enUnit: "interviewees", year: 2022, n1: 31, n2: 274,
  },
  {
    key: "repair", zh: "维修咖啡馆", en: "repair cafe",
    zhPerson: "简宁", enPerson: "Jian Ning", zhPlace: "溪桥镇", enPlace: "Xiqiao",
    zhDetail: "每月一次让居民带坏电器来一起修", enDetail: "monthly sessions where residents bring broken appliances to fix together",
    zhUnit: "场活动", enUnit: "events", year: 2023, n1: 15, n2: 198,
  },
];

function narrativeZh(t, variant) {
  const base = { year: t.year, person: t.zhPerson, place: t.zhPlace, topic: t.zh, unit: t.zhUnit, n1: t.n1, n2: t.n2, detail: t.zhDetail };
  const templates = [
    `${base.year} 年，${base.person}在${base.place}启动了“${base.topic}”试点，首批覆盖 ${base.n1} ${base.unit}，收到 ${base.n2} 条反馈。项目重点是${base.detail}。`,
    `“${base.topic}”由${base.person}负责推进。${base.year} 年首轮覆盖 ${base.n1} ${base.unit}，${base.n2} 条反馈被逐条归档；核心做法是${base.detail}。`,
    `${base.place}的“${base.topic}”试验从 ${base.year} 年开始，${base.person}定下的首要目标是${base.detail}。首轮涉及 ${base.n1} ${base.unit}，记录 ${base.n2} 条反馈。`,
    `${base.person}这样描述“${base.topic}”：${base.detail}。${base.year} 年的首轮覆盖 ${base.n1} ${base.unit}，并留下 ${base.n2} 条可查反馈。`,
    `在${base.place}，${base.person}完成了${base.topic}的第一轮试验（${base.year} 年）：${base.detail}；首轮纳入 ${base.n1} ${base.unit}，${base.n2} 条反馈进入公开档案。`,
  ];
  return templates[variant % templates.length];
}

function narrativeEn(t, variant) {
  const base = { year: t.year, person: t.enPerson, place: t.enPlace, topic: t.en, unit: t.enUnit, n1: t.n1, n2: t.n2, detail: t.enDetail };
  const templates = [
    `In ${base.year}, ${base.person} launched the "${base.topic}" pilot in ${base.place}, covering ${base.n1} ${base.unit} and collecting ${base.n2} pieces of feedback. The focus was ${base.detail}.`,
    `"${base.topic}" is led by ${base.person}. The first round in ${base.year} covered ${base.n1} ${base.unit} and archived ${base.n2} pieces of feedback; the core approach was ${base.detail}.`,
    `The "${base.topic}" trial in ${base.place} began in ${base.year}, with ${base.person} making ${base.detail} the primary goal. It involved ${base.n1} ${base.unit} and recorded ${base.n2} pieces of feedback.`,
    `${base.person} describes "${base.topic}" this way: ${base.detail}. The ${base.year} round covered ${base.n1} ${base.unit} and left ${base.n2} searchable comments.`,
    `In ${base.place}, ${base.person} completed the first "${base.topic}" trial in ${base.year}: ${base.detail}; ${base.n1} ${base.unit} were included and ${base.n2} pieces of feedback entered the public archive.`,
  ];
  return templates[variant % templates.length];
}

function explainSource(t, lang, seq) {
  const fn = `collect${t.key[0].toUpperCase()}${t.key.slice(1)}`;
  const limit = 6 + (seq % 9);
  const score = 2 + (seq % 4);
  const comment = lang === "zh"
    ? `// 从条目中筛出高分项，最多保留 limit 条`
    : `// keep high-score items, at most limit`;
  return {
    source: [
      "```js",
      comment,
      `function ${fn}(items, limit = ${limit}) {`,
      "  const kept = [];",
      "  for (const item of items) {",
      `    if (item.score >= ${score}) kept.push(item);`,
      "    if (kept.length === limit) break;",
      "  }",
      "  return kept;",
      "}",
      "```",
    ].join("\n"),
    fn,
    limit,
    score,
  };
}

const INSTRUCTION = {
  rewrite: {
    zh: "把下面这段文字改写得更简洁、正式，保留所有数字、人名和地名，不要新增事实。只输出改写后的正文。",
    en: "Rewrite the text below into concise, formal prose. Keep every number, person and place name; add no new facts. Output only the rewritten text.",
  },
  summarize: {
    zh: "把下面这段文字总结为 3 条要点，使用 Markdown 无序列表；保留所有数字、人名和地名，不要新增事实。只输出摘要。",
    en: "Summarize the text below into 3 bullet points using a Markdown unordered list. Keep every number, person and place name; add no new facts. Output only the summary.",
  },
  outline: {
    zh: "为下面这段文字生成三级大纲：至少 2 个二级标题、3 个三级标题；保留所有数字、人名和地名。只输出大纲。",
    en: "Create a three-level outline of the text below with at least 2 H2 headings and 3 H3 headings. Keep every number, person and place name. Output only the outline.",
  },
  continue: {
    zh: "接着下面这段文字续写 80–120 字，保持原有语气和主题，不重复原文，不新增数字或人名。只输出续写内容。",
    en: "Continue the text below with 80–120 words in the same tone and on the same topic. Do not repeat the original; add no new numbers or names. Output only the continuation.",
  },
  explain: {
    zh: "解释下面这段代码在做什么，指出输入、输出和一个风险点；不要执行代码，不要新增数字。只输出解释。",
    en: "Explain what the code below does, naming its input, output and one risk. Do not execute it and add no new numbers. Output only the explanation.",
  },
  translate: {
    zh: "把下面这段中文翻译成英文，保留所有数字，不要增删事实。只输出译文。",
    en: "Translate the English text below into Chinese. Keep every number; add or remove no facts. Output only the translation.",
  },
};

const PLAN = [
  ["rewrite", "zh", 17],
  ["rewrite", "en", 17],
  ["summarize", "zh", 17],
  ["summarize", "en", 17],
  ["outline", "zh", 17],
  ["outline", "en", 17],
  ["continue", "zh", 17],
  ["continue", "en", 17],
  ["explain", "zh", 16],
  ["explain", "en", 16],
  ["translate", "zh", 16],
  ["translate", "en", 16],
];

const items = [];
let n = 0;

for (const [task, lang, count] of PLAN) {
  for (let k = 0; k < count; k += 1) {
    const topic = TOPICS[(n * 5 + k * 7 + 3) % TOPICS.length];
    const variant = (n + k) % 5;
    const id = `f28-${String(n + 1).padStart(3, "0")}-${task}-${lang}`;
    const scope = task === "outline" || task === "summarize" ? "document" : task === "continue" ? "paragraph" : "selection";
    let source = "";
    let anchors = [];
    let targetScript = lang === "zh" ? "han" : "latin";
    let minChars = 0;
    let maxChars = 0;
    let markers = [];
    let mustMention = [];
    let allowedExtraNumbers = [];

    if (task === "explain") {
      const code = explainSource(topic, lang, k);
      source = code.source;
      anchors = ["items", "limit", "score"];
      minChars = 80;
      maxChars = 800;
      mustMention = lang === "zh" ? ["输入", "输出", "风险"] : ["input", "output", "risk"];
      allowedExtraNumbers = [String(code.limit), String(code.score), "1", "0"];
      targetScript = lang === "zh" ? "han" : "latin";
    } else {
      source = lang === "zh" ? narrativeZh(topic, variant) : narrativeEn(topic, variant);
      if (task === "translate") {
        targetScript = lang === "zh" ? "latin" : "han";
        anchors = [String(topic.year), String(topic.n1), String(topic.n2)];
        minChars = lang === "zh" ? Math.floor(source.length * 1.2) : Math.floor(source.length * 0.25);
        maxChars = lang === "zh" ? Math.ceil(source.length * 4) : Math.ceil(source.length * 1.4);
      } else if (task === "continue") {
        anchors = [];
        targetScript = lang === "zh" ? "han" : "latin";
        minChars = lang === "zh" ? 80 : 350;
        maxChars = lang === "zh" ? 220 : 900;
      } else {
        anchors = [
          lang === "zh" ? topic.zh : topic.en,
          lang === "zh" ? topic.zhPerson : topic.enPerson,
          String(topic.year),
          String(topic.n1),
          String(topic.n2),
        ];
        targetScript = lang === "zh" ? "han" : "latin";
        if (task === "rewrite") {
          minChars = Math.floor(source.length * 0.55);
          maxChars = Math.ceil(source.length * 1.6);
        } else if (task === "summarize") {
          minChars = lang === "zh" ? 50 : 40;
          maxChars = lang === "zh" ? 500 : 450;
          markers = ["unordered-list-3"];
          allowedExtraNumbers = ["3"];
        } else if (task === "outline") {
          minChars = lang === "zh" ? 70 : 60;
          maxChars = lang === "zh" ? 800 : 700;
          markers = lang === "zh" ? ["outline-zh-2-3"] : ["h2-2", "h3-3"];
        }
      }
    }

    items.push({
      id,
      dataset_version: DATASET_VERSION,
      fictional: true,
      task,
      lang,
      target_lang: task === "translate" ? (lang === "zh" ? "en" : "zh") : lang,
      scope,
      instruction: INSTRUCTION[task][lang],
      source,
      anchors,
      target_script: targetScript,
      min_chars: minChars,
      max_chars: maxChars,
      markers,
      must_mention: mustMention,
      allowed_extra_numbers: allowedExtraNumbers,
      topic: topic.key,
    });
    n += 1;
  }
}

if (items.length !== 200) throw new Error(`expected 200 samples, got ${items.length}`);

const lines = items.map((item) => JSON.stringify(item));
const payload = `${lines.join("\n")}\n`;
fs.writeFileSync(OUT, payload, "utf8");
const sha = crypto.createHash("sha256").update(payload).digest("hex");

const counts = items.reduce((acc, item) => {
  acc[`${item.task}:${item.lang}`] = (acc[`${item.task}:${item.lang}`] || 0) + 1;
  return acc;
}, {});
console.log(JSON.stringify({ out: OUT, count: items.length, sha256: sha, counts }, null, 2));
