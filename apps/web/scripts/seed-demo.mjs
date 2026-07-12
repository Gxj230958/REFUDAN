// One-off demo seed / full reset for the REFUDAN local MySQL store.
//
// What it does:
//   1. Connects to MySQL using DATABASE_URL (from apps/web/.env).
//   2. Ensures the schema exists (CREATE TABLE IF NOT EXISTS ...).
//   3. WIPES every refudan_* table (users, sessions, profiles, business data).
//   4. Inserts 1 admin account, 6 demo "学长" (senior) agents that look like
//      real user-built agents, and 1 ready-to-test "学弟" (junior) account with a
//      completed build job so it can immediately start A2A.
//
// Passwords are bcrypt-hashed the same way the app does (bcryptjs, cost 10), so
// every account can log in through /login normally.
//
// Run from apps/web:
//   node --env-file=.env scripts/seed-demo.mjs
//
// Re-runnable: it fully clears and re-seeds each time.

import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run with: node --env-file=.env scripts/seed-demo.mjs");
  process.exit(1);
}

// --- Credentials (documented in DEMO_ACCOUNTS.md) ---------------------------
const SENIOR_PASSWORD = "Refudan123!";
const JUNIOR_PASSWORD = "Refudan123!";
const ADMIN_PASSWORD = "Admin@Refudan2026";

const now = () => new Date().toISOString();
const day = () => now().slice(0, 10);
const CONSENT = "refudan-consent-v1";

function slug(...parts) {
  return parts
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function completionScore({ sourceCount, evidenceCount, bannedTopicsCount, timelineCount }) {
  const structured = Math.min(100, 45 + timelineCount * 18);
  const sourceCoverage = Math.min(100, 40 + sourceCount * 30);
  const shadowTraining = Math.min(100, 55 + bannedTopicsCount * 10);
  const evidenceDensity = Math.min(100, 35 + evidenceCount * 12);
  const total = Math.round(
    structured * 0.4 + sourceCoverage * 0.3 + shadowTraining * 0.2 + evidenceDensity * 0.1,
  );
  return { structured, sourceCoverage, shadowTraining, evidenceDensity, total };
}

function sourceAccount(platform, url) {
  return {
    id: slug(platform, url),
    platform,
    url,
    consentGranted: true,
    consentVersion: CONSENT,
    consentedAt: now(),
    lastConsentScope: "source_vault",
    status: "collected",
    evidenceCount: 3,
    lastCollectedAt: now(),
  };
}

// Faithful re-implementation of createSeniorProfile() from lib/store.ts, with a
// per-agent persona so the seeded seniors feel individually authored.
function buildSeniorProfile(draft) {
  const timeline = [
    {
      id: `${draft.userId}-t1`,
      title: "校园探索与方向切换",
      organization: draft.school,
      stage: "campus",
      startedAt: "2022-09",
      endedAt: "2023-06",
      summary: `从 ${draft.major} 出发，逐步聚焦到 ${draft.goal}，形成可复述的方法论。`,
      schoolTier: 5,
      majorCluster: 4,
      domain: draft.goal.includes("科研") ? 4 : 5,
      organizationType: 1,
      roleType: 2,
      phase: 1,
      skills: draft.skillLabels.slice(0, 3),
      outcomes: ["方向澄清", "材料沉淀"],
    },
    {
      id: `${draft.userId}-t2`,
      title: "核心成果节点",
      organization: draft.resultOrg ?? "Target Path",
      stage: "result",
      startedAt: "2024-01",
      endedAt: "2025-05",
      summary: draft.summary,
      schoolTier: 5,
      majorCluster: 4,
      domain: 5,
      organizationType: 3,
      roleType: 4,
      phase: 4,
      skills: draft.skillLabels,
      outcomes: [draft.targetVision, "路径总结", "复盘资料"],
    },
  ];

  const completion = completionScore({
    sourceCount: 2,
    evidenceCount: draft.evidence.length,
    bannedTopicsCount: draft.persona.bannedTopics.length,
    timelineCount: timeline.length,
  });

  return {
    id: `profile-${draft.userId}`,
    userId: draft.userId,
    displayName: draft.displayName,
    role: "senior",
    email: draft.email,
    school: draft.school,
    major: draft.major,
    goal: draft.goal,
    targetVision: draft.targetVision,
    summary: draft.summary,
    scenarios: draft.scenarios,
    privacyTier: "handshake",
    sourceAccounts: [
      sourceAccount("github", draft.githubUrl),
      sourceAccount("xiaohongshu", draft.xhsUrl),
    ],
    experienceTimeline: timeline,
    skillGraph: draft.skillLabels.map((skill, index) => ({
      id: `${draft.userId}-skill-${index}`,
      label: skill,
      kind: "skill",
      weight: 0.7 + index * 0.04,
      relations: [draft.goal, draft.targetVision],
    })),
    persona: draft.persona,
    evidence: draft.evidence,
    contactUnlock: draft.contact,
    completion,
    rating: { average: draft.ratingAverage, count: draft.ratingCount },
    badges: draft.badges,
    sincereCredits: 0,
    sincereCreditsDailyLimit: 10,
    sincereCreditsLastResetAt: day(),
    mentorCredits: Math.max(0, draft.ratingCount * 2),
    verifiedByEmail: true,
    publishedAt: now(),
    unpublishedAt: null,
    updatedAt: now(),
  };
}

// --- Demo seniors (fabricated personas, not real people) --------------------
const SENIORS = [
  {
    userId: "senior-chen-sirui",
    displayName: "陈思睿",
    email: "chen.sirui@demo.refudan.cn",
    school: "复旦大学",
    major: "统计学",
    graduationYear: 2025,
    goal: "保研 / 量化研究实习",
    targetVision: "量化研究 + 学术申请双通道",
    resultOrg: "头部量化私募（实习）",
    summary: "从数学竞赛转向统计研究和量化实习，擅长用可解释的路径拆解保研与求职节奏。",
    scenarios: ["career", "research"],
    skillLabels: ["路径设计", "量化研究", "申请材料", "面试复盘"],
    evidence: [
      "已授权 GitHub 与小红书资料，含项目总结与量化面试复盘",
      "完成 Shadow Training，能区分公开层与握手后可讲的内容",
      "历史真人引荐转化率高于平均值，回答偏结构化",
      "整理过一份统计 → 量化的选课与项目清单",
    ],
    githubUrl: "https://github.com/demo-chen-stats",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-chen",
    contact: {
      wechat: "demo-chen-sirui",
      email: "chen.sirui@demo.refudan.cn",
      xiaohongshu: "@陈思睿(demo)",
    },
    badges: ["高回应率", "结构化拆解"],
    ratingAverage: 4.8,
    ratingCount: 14,
    persona: {
      archetype: "理性拆解型学长",
      tone: "冷静、条理清晰、先给框架再落细节",
      personalityAxes: { ambition: 82, academicPractical: 48, warmth: 66, directness: 72 },
      bannedTopics: ["实习公司内部策略", "未公开导师评价"],
      suggestedOpeners: [
        "你现在最难的是选方向，还是把手里的东西做成能拿得出手的成果？",
        "先说结论：保研和量化其实不冲突，你想先聊哪条线？",
      ],
      citationStyle: "每轮引用 1-2 条脱敏经历，不展开敏感原文",
    },
  },
  {
    userId: "senior-lin-yizhou",
    displayName: "林亦舟",
    email: "lin.yizhou@demo.refudan.cn",
    school: "复旦大学",
    major: "计算机科学与技术",
    graduationYear: 2024,
    goal: "大厂实习 / AI 工程",
    targetVision: "从研究工程化到 AI 应用落地",
    resultOrg: "头部互联网大厂（AI 平台）",
    summary: "走过从科研助理到大厂 AI 工程的分叉路径，擅长回答工程落地、实习节奏与项目协作。",
    scenarios: ["career", "collaboration"],
    skillLabels: ["系统设计", "模型部署", "实习策略", "项目协作"],
    evidence: [
      "公开项目仓库包含系统设计文档与实验复盘",
      "A2A 回答偏实操，适合问题清单化沟通",
      "近期活跃更新 Agent 档案与技能图谱",
    ],
    githubUrl: "https://github.com/demo-lin-ai",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-lin",
    contact: {
      wechat: "demo-lin-yizhou",
      email: "lin.yizhou@demo.refudan.cn",
      xiaohongshu: "@林亦舟(demo)",
    },
    badges: ["分叉参考", "项目协作达人"],
    ratingAverage: 4.6,
    ratingCount: 11,
    persona: {
      archetype: "实操派工程学长",
      tone: "直接、接地气、喜欢给可执行清单",
      personalityAxes: { ambition: 78, academicPractical: 70, warmth: 70, directness: 80 },
      bannedTopics: ["公司内部机密", "未公开薪资细节"],
      suggestedOpeners: [
        "别纠结完美简历，先说你现在能跑起来的项目是什么？",
        "想进大厂 AI，先看你缺的是工程能力还是项目故事，我们对一下。",
      ],
      citationStyle: "用具体项目和踩坑经历佐证，不谈内部机密",
    },
  },
  {
    userId: "senior-zhao-heyin",
    displayName: "赵和音",
    email: "zhao.heyin@demo.refudan.cn",
    school: "复旦大学",
    major: "金融工程",
    graduationYear: 2025,
    goal: "保研 / 金融科技实习",
    targetVision: "交叉学科路径设计与项目包装",
    resultOrg: "金融科技公司（实习）",
    summary: "擅长帮助数学、统计背景的同学切入金融科技与跨学科项目，强在差异化闪光点包装。",
    scenarios: ["career", "collaboration"],
    skillLabels: ["交叉路径", "项目包装", "实习申请", "路径比较"],
    evidence: [
      "有多次跨专业协作经验，可解释差异化闪光点",
      "可提供脱敏项目总结与材料组织建议",
      "破冰简报质量稳定，适合目标倒推式沟通",
    ],
    githubUrl: "https://github.com/demo-zhao-fintech",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-zhao",
    contact: {
      wechat: "demo-zhao-heyin",
      email: "zhao.heyin@demo.refudan.cn",
      xiaohongshu: "@赵和音(demo)",
    },
    badges: ["交叉路径", "高评分"],
    ratingAverage: 4.9,
    ratingCount: 9,
    persona: {
      archetype: "跨界规划型学姐",
      tone: "温和、擅长共情、爱用类比讲清楚取舍",
      personalityAxes: { ambition: 74, academicPractical: 60, warmth: 82, directness: 62 },
      bannedTopics: ["他人隐私信息", "未公开录用结果"],
      suggestedOpeners: [
        "跨专业不是短板，关键是你的故事线，我先帮你理一理？",
        "你更想解决‘怎么选’，还是‘怎么把已有经历讲好’？",
      ],
      citationStyle: "用类比和脱敏案例讲取舍，不点名他人",
    },
  },
  {
    userId: "senior-su-mingzhe",
    displayName: "苏明哲",
    email: "su.mingzhe@demo.refudan.cn",
    school: "上海交通大学",
    major: "电子科学与技术",
    graduationYear: 2024,
    goal: "芯片设计 / 硬件研发",
    targetVision: "数字 IC 设计工程师成长路径",
    resultOrg: "半导体公司（数字 IC）",
    summary: "从电赛和课程项目一路做到数字 IC 岗位，擅长讲清硬件方向的选课、实习与秋招准备。",
    scenarios: ["career", "research"],
    skillLabels: ["数字电路", "Verilog", "硬件秋招", "项目复盘"],
    evidence: [
      "参与过多次电子设计竞赛并有获奖记录（脱敏）",
      "整理过数字 IC 方向的选课与实习地图",
      "熟悉硬件岗位的笔试面试节奏，可做模拟追问",
    ],
    githubUrl: "https://github.com/demo-su-ic",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-su",
    contact: {
      wechat: "demo-su-mingzhe",
      email: "su.mingzhe@demo.refudan.cn",
      xiaohongshu: "@苏明哲(demo)",
    },
    badges: ["硬核方向", "秋招过来人"],
    ratingAverage: 4.7,
    ratingCount: 8,
    persona: {
      archetype: "稳扎稳打的硬件学长",
      tone: "务实、耐心、强调基础和长期积累",
      personalityAxes: { ambition: 70, academicPractical: 66, warmth: 68, directness: 66 },
      bannedTopics: ["公司流片细节", "未公开项目参数"],
      suggestedOpeners: [
        "硬件这条路慢但稳，你现在卡在选方向还是补基础？",
        "先问一句，你更想走设计、验证还是偏软的方向？",
      ],
      citationStyle: "用竞赛与项目经历佐证，不透露敏感参数",
    },
  },
  {
    userId: "senior-he-zhiwei",
    displayName: "何知微",
    email: "he.zhiwei@demo.refudan.cn",
    school: "浙江大学",
    major: "生物医学工程",
    graduationYear: 2025,
    goal: "直博 / 海外 PhD 申请",
    targetVision: "科研训练到海外博士申请全流程",
    resultOrg: "海外高校（PhD offer）",
    summary: "本科即进组做科研，走通了直博与海外 PhD 申请两条线，擅长选题、套磁与文书打磨。",
    scenarios: ["research"],
    skillLabels: ["科研入门", "文献综述", "套磁与文书", "申请规划"],
    evidence: [
      "有一段完整的本科科研经历与一作/共作产出（脱敏）",
      "整理过套磁邮件与 SoP 的常见坑点清单",
      "熟悉海外申请时间线，可帮忙倒推关键节点",
    ],
    githubUrl: "https://github.com/demo-he-research",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-he",
    contact: {
      wechat: "demo-he-zhiwei",
      email: "he.zhiwei@demo.refudan.cn",
      xiaohongshu: "@何知微(demo)",
    },
    badges: ["科研引路", "申请规划"],
    ratingAverage: 4.9,
    ratingCount: 12,
    persona: {
      archetype: "科研规划型学姐",
      tone: "细致、鼓励型、擅长把大目标拆成时间线",
      personalityAxes: { ambition: 80, academicPractical: 40, warmth: 84, directness: 58 },
      bannedTopics: ["导师私下评价", "未公开的推荐信内容"],
      suggestedOpeners: [
        "先别焦虑，科研和申请都是时间线问题，你现在在哪一步？",
        "你更想聊怎么进组做出成果，还是怎么规划申请？",
      ],
      citationStyle: "用自己的申请时间线与踩坑经历举例，不谈他人隐私",
    },
  },
  {
    userId: "senior-shen-yifan",
    displayName: "沈亦凡",
    email: "shen.yifan@demo.refudan.cn",
    school: "同济大学",
    major: "软件工程",
    graduationYear: 2024,
    goal: "产品经理 / 大厂 PM",
    targetVision: "从技术背景转型产品的成长路径",
    resultOrg: "互联网大厂（产品）",
    summary: "技术出身转产品，擅长讲清 PM 的能力模型、项目经历包装和产品面试准备。",
    scenarios: ["career", "collaboration"],
    skillLabels: ["产品思维", "需求分析", "项目复盘", "产品面试"],
    evidence: [
      "主导过校园产品/比赛项目，有从 0 到 1 的完整经历",
      "整理过产品岗能力模型与面试高频问题清单",
      "擅长把技术项目改写成产品视角的经历故事",
    ],
    githubUrl: "https://github.com/demo-shen-pm",
    xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-shen",
    contact: {
      wechat: "demo-shen-yifan",
      email: "shen.yifan@demo.refudan.cn",
      xiaohongshu: "@沈亦凡(demo)",
    },
    badges: ["转型过来人", "产品面试"],
    ratingAverage: 4.5,
    ratingCount: 7,
    persona: {
      archetype: "技术转产品的引导者",
      tone: "健谈、善于提问、喜欢用案例带你想清楚",
      personalityAxes: { ambition: 76, academicPractical: 64, warmth: 76, directness: 68 },
      bannedTopics: ["公司未公开产品规划", "内部数据"],
      suggestedOpeners: [
        "转产品第一步不是背八股，先说你手里最能讲的项目是什么？",
        "你现在是想确认要不要转，还是已经决定、想知道怎么准备？",
      ],
      citationStyle: "用亲历项目和面试经历举例，不涉及内部数据",
    },
  },
];

// --- Ready-to-test junior (bonus, for verifying the A2A 破冰 flow) -----------
const JUNIOR = {
  userId: "junior-demo",
  displayName: "李芽",
  email: "junior@demo.refudan.cn",
  school: "复旦大学",
  major: "数学与应用数学",
  graduationYear: 2028,
  goal: "保研 / 大厂实习",
  targetVision: "3 年内形成可迁移的 AI + 数理建模路径",
  summary: "数学背景，正在探索保研与实习方向，想先和多位学长 Agent 做 A2A 预沟通再决定发力点。",
  scenarios: ["career", "research"],
  skillLabels: ["数理建模", "Python", "问题拆解", "论文精读"],
  evidence: [
    "已授权 GitHub 与小红书资料，含课程项目与建模比赛记录（脱敏）",
    "完成一次建档，能区分公开层与握手后内容",
    "整理过数学 → AI/量化 的候选路径清单",
    "有一段数学建模竞赛经历，可作为破冰话题",
  ],
  githubUrl: "https://github.com/demo-liya-math",
  xhsUrl: "https://www.xiaohongshu.com/user/profile/demo-liya",
  contact: { wechat: "demo-liya", email: "junior@demo.refudan.cn", xiaohongshu: "@李芽(demo)" },
  persona: {
    archetype: "求知型学弟/学妹",
    tone: "礼貌、真诚、有明确问题意识",
    personalityAxes: { ambition: 74, academicPractical: 52, warmth: 72, directness: 58 },
    bannedTopics: ["真实联系方式", "他人隐私"],
    suggestedOpeners: [
      "学长好，我想先弄清楚保研和实习该怎么排优先级。",
      "我是数学背景，想请教一下切入 AI/量化最该先补什么。",
    ],
    citationStyle: "提问前先说清自己的背景与已尝试的事",
  },
};

function buildJuniorProfile(draft) {
  const timeline = [
    {
      id: `${draft.userId}-t1`,
      title: "当前阶段画像",
      organization: draft.school,
      stage: "current",
      startedAt: "2025-09",
      summary: "处于资料聚合与路径探索期，适合先和多位学长 Agent 进行 A2A 预沟通。",
      schoolTier: 5,
      majorCluster: 5,
      domain: 3,
      organizationType: 1,
      roleType: 2,
      phase: 1,
      skills: ["问题拆解", "资料归档"],
      outcomes: ["方向确认"],
    },
    {
      id: `${draft.userId}-t2`,
      title: "数学建模竞赛经历",
      organization: draft.school,
      stage: "result",
      startedAt: "2024-09",
      endedAt: "2024-11",
      summary: "参与数学建模竞赛，负责建模与代码实现，形成一段可复述的项目经历。",
      schoolTier: 5,
      majorCluster: 4,
      domain: 4,
      organizationType: 1,
      roleType: 3,
      phase: 2,
      skills: draft.skillLabels.slice(0, 3),
      outcomes: ["建模能力", "团队协作"],
    },
  ];

  const completion = completionScore({
    sourceCount: 2,
    evidenceCount: draft.evidence.length,
    bannedTopicsCount: draft.persona.bannedTopics.length,
    timelineCount: timeline.length,
  });

  return {
    id: `profile-${draft.userId}`,
    userId: draft.userId,
    displayName: draft.displayName,
    role: "junior",
    email: draft.email,
    school: draft.school,
    major: draft.major,
    goal: draft.goal,
    targetVision: draft.targetVision,
    summary: draft.summary,
    scenarios: draft.scenarios,
    privacyTier: "handshake",
    sourceAccounts: [
      sourceAccount("github", draft.githubUrl),
      sourceAccount("xiaohongshu", draft.xhsUrl),
    ],
    experienceTimeline: timeline,
    skillGraph: draft.skillLabels.map((skill, index) => ({
      id: `${draft.userId}-skill-${index}`,
      label: skill,
      kind: "skill",
      weight: 0.7 + index * 0.04,
      relations: [draft.goal, draft.targetVision],
    })),
    persona: draft.persona,
    evidence: draft.evidence,
    contactUnlock: draft.contact,
    completion,
    rating: { average: 0, count: 0 },
    badges: ["待发力", "已建档"],
    sincereCredits: 10,
    sincereCreditsDailyLimit: 10,
    sincereCreditsLastResetAt: day(),
    mentorCredits: 0,
    verifiedByEmail: true,
    publishedAt: undefined,
    unpublishedAt: null,
    updatedAt: now(),
  };
}

const ADMIN = {
  id: "admin-demo",
  role: "admin",
  displayName: "平台管理员",
  email: "admin@demo.refudan.cn",
  school: "复旦大学",
  major: "平台运营",
  graduationYear: 2020,
};

// ---------------------------------------------------------------------------

async function ensureSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_users (
      id VARCHAR(191) PRIMARY KEY,
      role VARCHAR(32) NOT NULL,
      display_name VARCHAR(191) NOT NULL,
      email VARCHAR(191) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      school VARCHAR(191) NULL,
      major VARCHAR(191) NULL,
      graduation_year INT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_auth_sessions (
      id VARCHAR(191) PRIMARY KEY,
      user_id VARCHAR(191) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_refudan_auth_sessions_user_id (user_id),
      INDEX idx_refudan_auth_sessions_expires_at (expires_at)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_profiles (
      id VARCHAR(191) PRIMARY KEY,
      user_id VARCHAR(191) NOT NULL,
      display_name VARCHAR(191) NOT NULL,
      role VARCHAR(32) NOT NULL,
      email VARCHAR(191) NOT NULL,
      school VARCHAR(191) NOT NULL,
      major VARCHAR(191) NOT NULL,
      goal TEXT NOT NULL,
      target_vision TEXT NOT NULL,
      privacy_tier VARCHAR(32) NOT NULL,
      summary TEXT NOT NULL,
      scenarios JSON NOT NULL,
      source_accounts JSON NOT NULL,
      experience_timeline JSON NOT NULL,
      skill_graph JSON NOT NULL,
      persona JSON NOT NULL,
      evidence JSON NOT NULL,
      contact_unlock JSON NOT NULL,
      completion JSON NOT NULL,
      rating JSON NOT NULL,
      badges JSON NOT NULL,
      sincere_credits INT NOT NULL DEFAULT 0,
      sincere_credits_daily_limit INT NOT NULL DEFAULT 10,
      sincere_credits_last_reset_at VARCHAR(64) NULL,
      mentor_credits INT NOT NULL DEFAULT 0,
      verified_by_email BOOLEAN NOT NULL DEFAULT FALSE,
      published_at VARCHAR(64) NULL,
      unpublished_at VARCHAR(64) NULL,
      updated_at VARCHAR(64) NOT NULL,
      trajectory_embedding_json JSON NULL,
      INDEX idx_refudan_profiles_user_id (user_id),
      INDEX idx_refudan_profiles_role (role)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_build_jobs (
      id VARCHAR(191) PRIMARY KEY,
      viewer_id VARCHAR(191) NOT NULL,
      status VARCHAR(32) NOT NULL,
      source_accounts JSON NOT NULL,
      active_result BOOLEAN NOT NULL DEFAULT FALSE,
      result_snapshot JSON NULL,
      diagnostics JSON NULL,
      input_payload JSON NULL,
      profile_id VARCHAR(191) NULL,
      summary TEXT NULL,
      error TEXT NULL,
      created_at VARCHAR(64) NOT NULL,
      completed_at VARCHAR(64) NULL,
      INDEX idx_refudan_build_jobs_viewer_id (viewer_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_sessions (
      id VARCHAR(191) PRIMARY KEY,
      junior_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      scenario VARCHAR(32) NOT NULL,
      query TEXT NOT NULL,
      status VARCHAR(32) NOT NULL,
      sincerity_spent INT NOT NULL DEFAULT 0,
      match_snapshot JSON NULL,
      proof_of_work JSON NOT NULL,
      protocol_stage VARCHAR(64) NOT NULL,
      round_index INT NOT NULL DEFAULT 1,
      next_action_hint TEXT NOT NULL,
      mutual_checklist JSON NOT NULL,
      open_questions JSON NOT NULL,
      turn_count INT NOT NULL DEFAULT 0,
      protocol_events JSON NOT NULL,
      turns JSON NOT NULL,
      generated_briefing JSON NOT NULL,
      negotiation_summary JSON NOT NULL,
      created_at VARCHAR(64) NOT NULL,
      updated_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_sessions_junior_id (junior_id),
      INDEX idx_refudan_sessions_senior_id (senior_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_handoff_requests (
      id VARCHAR(191) PRIMARY KEY,
      session_id VARCHAR(191) NOT NULL,
      junior_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      status VARCHAR(32) NOT NULL,
      note TEXT NOT NULL,
      response_note TEXT NULL,
      settlement_status VARCHAR(64) NULL,
      requested_at VARCHAR(64) NOT NULL,
      responded_at VARCHAR(64) NULL,
      settled_at VARCHAR(64) NULL,
      INDEX idx_refudan_handoff_requests_senior_id (senior_id),
      INDEX idx_refudan_handoff_requests_junior_id (junior_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_ratings (
      id VARCHAR(191) PRIMARY KEY,
      session_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      junior_id VARCHAR(191) NOT NULL,
      score INT NOT NULL,
      note TEXT NOT NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_ratings_senior_id (senior_id),
      INDEX idx_refudan_ratings_junior_id (junior_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_profile_versions (
      id VARCHAR(191) PRIMARY KEY,
      profile_id VARCHAR(191) NOT NULL,
      user_id VARCHAR(191) NOT NULL,
      summary TEXT NOT NULL,
      target_vision TEXT NOT NULL,
      privacy_tier VARCHAR(32) NOT NULL,
      banned_topics JSON NOT NULL,
      personality_axes JSON NOT NULL,
      source_count INT NOT NULL DEFAULT 0,
      evidence_count INT NOT NULL DEFAULT 0,
      completion_total INT NOT NULL DEFAULT 0,
      persona_archetype VARCHAR(191) NOT NULL,
      persona_tone VARCHAR(191) NOT NULL,
      suggested_openers JSON NOT NULL,
      top_skills JSON NOT NULL,
      path_tags JSON NOT NULL,
      evidence_preview JSON NOT NULL,
      timeline_titles JSON NOT NULL,
      reason VARCHAR(64) NOT NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_profile_versions_user_id (user_id)
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_audit_logs (
      id VARCHAR(191) PRIMARY KEY,
      created_at VARCHAR(64) NOT NULL,
      event_type VARCHAR(64) NOT NULL,
      actor_type VARCHAR(64) NOT NULL,
      actor_id VARCHAR(191) NULL,
      subject_user_id VARCHAR(191) NULL,
      severity VARCHAR(32) NOT NULL,
      summary TEXT NOT NULL,
      metadata JSON NULL,
      INDEX idx_refudan_audit_logs_subject_user_id (subject_user_id),
      INDEX idx_refudan_audit_logs_actor_id (actor_id)
    )`);
}

async function wipe(pool) {
  const tables = [
    "refudan_auth_sessions",
    "refudan_audit_logs",
    "refudan_ratings",
    "refudan_handoff_requests",
    "refudan_sessions",
    "refudan_build_jobs",
    "refudan_profile_versions",
    "refudan_profiles",
    "refudan_users",
  ];
  for (const table of tables) {
    await pool.query(`DELETE FROM ${table}`);
  }
}

async function insertUser(pool, user, passwordHash) {
  await pool.query(
    `INSERT INTO refudan_users (id, role, display_name, email, password_hash, school, major, graduation_year)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      user.id,
      user.role,
      user.displayName,
      user.email,
      passwordHash,
      user.school ?? null,
      user.major ?? null,
      user.graduationYear ?? null,
    ],
  );
}

async function insertProfile(pool, p) {
  await pool.query(
    `INSERT INTO refudan_profiles (
       id, user_id, display_name, role, email, school, major, goal, target_vision,
       privacy_tier, summary, scenarios, source_accounts, experience_timeline, skill_graph,
       persona, evidence, contact_unlock, completion, rating, badges, sincere_credits,
       sincere_credits_daily_limit, sincere_credits_last_reset_at, mentor_credits,
       verified_by_email, published_at, unpublished_at, updated_at, trajectory_embedding_json
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.id,
      p.userId,
      p.displayName,
      p.role,
      p.email,
      p.school,
      p.major,
      p.goal,
      p.targetVision,
      p.privacyTier,
      p.summary,
      JSON.stringify(p.scenarios),
      JSON.stringify(p.sourceAccounts),
      JSON.stringify(p.experienceTimeline),
      JSON.stringify(p.skillGraph),
      JSON.stringify(p.persona),
      JSON.stringify(p.evidence),
      JSON.stringify(p.contactUnlock),
      JSON.stringify(p.completion),
      JSON.stringify(p.rating),
      JSON.stringify(p.badges),
      p.sincereCredits,
      p.sincereCreditsDailyLimit ?? 10,
      p.sincereCreditsLastResetAt ?? null,
      p.mentorCredits,
      p.verifiedByEmail,
      p.publishedAt ?? null,
      p.unpublishedAt ?? null,
      p.updatedAt,
      null,
    ],
  );
}

async function insertCompletedBuildJob(pool, profile) {
  await pool.query(
    `INSERT INTO refudan_build_jobs (
       id, viewer_id, status, source_accounts, active_result, result_snapshot, diagnostics,
       input_payload, profile_id, summary, error, created_at, completed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `build-${profile.userId}-seed`,
      profile.userId,
      "completed",
      JSON.stringify(profile.sourceAccounts),
      true,
      null,
      null,
      null,
      profile.id,
      "种子建档：已完成一次结构化建档。",
      null,
      now(),
      now(),
    ],
  );
}

async function insertAudit(pool, summary, metadata) {
  await pool.query(
    `INSERT INTO refudan_audit_logs (id, created_at, event_type, actor_type, actor_id, subject_user_id, severity, summary, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `audit-seed-${slug(summary).slice(0, 24)}-${Math.round(Math.random() * 1e6)}`,
      now(),
      "seed.imported",
      "system",
      null,
      null,
      "info",
      summary,
      JSON.stringify(metadata ?? null),
    ],
  );
}

async function main() {
  const pool = mysql.createPool({
    uri: DATABASE_URL,
    charset: "utf8mb4",
    dateStrings: true,
    connectionLimit: 5,
  });

  try {
    console.log("→ Ensuring schema ...");
    await ensureSchema(pool);

    console.log("→ Wiping all REFUDAN tables ...");
    await wipe(pool);

    const seniorHash = await bcrypt.hash(SENIOR_PASSWORD, 10);
    const juniorHash = await bcrypt.hash(JUNIOR_PASSWORD, 10);
    const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);

    console.log("→ Inserting admin ...");
    await insertUser(pool, ADMIN, adminHash);

    console.log(`→ Inserting ${SENIORS.length} demo seniors ...`);
    for (const draft of SENIORS) {
      await insertUser(
        pool,
        {
          id: draft.userId,
          role: "senior",
          displayName: draft.displayName,
          email: draft.email,
          school: draft.school,
          major: draft.major,
          graduationYear: draft.graduationYear,
        },
        seniorHash,
      );
      await insertProfile(pool, buildSeniorProfile(draft));
    }

    console.log("→ Inserting ready-to-test junior ...");
    await insertUser(
      pool,
      {
        id: JUNIOR.userId,
        role: "junior",
        displayName: JUNIOR.displayName,
        email: JUNIOR.email,
        school: JUNIOR.school,
        major: JUNIOR.major,
        graduationYear: JUNIOR.graduationYear,
      },
      juniorHash,
    );
    const juniorProfile = buildJuniorProfile(JUNIOR);
    await insertProfile(pool, juniorProfile);
    await insertCompletedBuildJob(pool, juniorProfile);

    await insertAudit(pool, "系统已重置并导入 demo 学长、管理员与测试学弟账号。", {
      seniors: SENIORS.length,
      admin: 1,
      junior: 1,
    });

    // Report counts.
    const [[u]] = await pool.query("SELECT COUNT(*) AS n FROM refudan_users");
    const [[p]] = await pool.query("SELECT COUNT(*) AS n FROM refudan_profiles");
    const [[b]] = await pool.query("SELECT COUNT(*) AS n FROM refudan_build_jobs");

    console.log("\n✅ Seed complete.");
    console.log(`   users=${u.n}  profiles=${p.n}  buildJobs=${b.n}`);
    console.log("\nAccounts:");
    console.log(`   [admin]  ${ADMIN.email}  /  ${ADMIN_PASSWORD}`);
    for (const s of SENIORS) {
      console.log(`   [senior] ${s.email}  /  ${SENIOR_PASSWORD}   (${s.displayName} · ${s.school} ${s.major})`);
    }
    console.log(`   [junior] ${JUNIOR.email}  /  ${JUNIOR_PASSWORD}   (${JUNIOR.displayName}, A2A-ready)`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("\n❌ Seed failed:", error);
  process.exit(1);
});
