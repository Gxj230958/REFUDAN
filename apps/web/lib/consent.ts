export const CURRENT_COLLECTION_CONSENT_VERSION = "refudan-consent-v1";

export const COLLECTION_CONSENT_TITLE = "REFUDAN 数据抓取与 Agent 建档授权";

export const COLLECTION_CONSENT_SUMMARY =
  "我确认这些链接属于我本人，且同意 REFUDAN 访问我主动提交的 GitHub / 小红书页面，用于抓取公开或我已授权可见的内容，并生成专属 Agent。";

export const COLLECTION_CONSENT_SCOPE = [
  "仅处理用户主动提交的 URL，不进行站外扩展抓取。",
  "GitHub 仅抓公开 profile、README、置顶仓库与近期活动摘要。",
  "小红书仅在已登录的受控 CDP 会话下抓取用户授权主页内容。",
  "抓取结果只用于 Experience Timeline、Skill Graph、Persona Pack 与 A2A 能力构建。",
];
