import Link from "next/link";
import { RoleEntryActions } from "@/components/role-entry-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Reveal, StaggerItem, StaggerList } from "@/components/ui/reveal";

const benefits = [
  "把你的经验沉淀成可复用的数字分身，不需要本人始终在线。",
  "先由 Agent 过滤低质量请求，减少无效打扰。",
  "在保护隐私和边界的前提下，让高价值经验形成可积累的数字资产。",
];

const steps = [
  "上传资料：提交公开资料来源并显式授权抓取。",
  "微调 Agent：校准语气、人格坐标和禁说主题。",
  "接收请求：查看 A2A 结果、学弟背景和匹配理由。",
  "批准真人沟通：只在合适的时候解锁联系方式。",
];

export const metadata = {
  title: "REFUDAN｜学长入口",
};

export default function SeniorEntryPage() {
  return (
    <section className="page-section">
      <div className="page-stack">
        <div className="hero-panel">
          <Card>
            <CardContent className="p-8">
              <StaggerList className="page-stack" delayChildren={0.06} step={0.06}>
                <StaggerItem>
                  <Badge
                    className="w-fit border-[#d8ebf8] bg-[#f0f9ff] text-[#0b1d37] dark:border-[#16365f] dark:bg-[#020f22] dark:text-[#dceff9]"
                    variant="warning"
                  >
                    senior
                  </Badge>
                </StaggerItem>
                <StaggerItem>
                  <h1 className="hero-title">把经验变成你的数字资产</h1>
                </StaggerItem>
                <StaggerItem>
                  <p className="hero-copy">
                    REFUDAN 为你完成筛选、背景核验与礼貌协商，你的经验会帮助更多学子
                  </p>
                </StaggerItem>
                <StaggerItem>
                  <RoleEntryActions
                    primaryClassName="bg-card text-card-foreground dark:border-[#051938] dark:bg-[#051938] dark:text-[#dceff9] dark:hover:bg-[#0b2b5a] cta-sheen"
                    primaryHref="/register?role=senior"
                    primaryLabel="注册学长账号"
                    role="senior"
                    secondaryHref="/login"
                    secondaryLabel="已有账号，去登录"
                  />
                </StaggerItem>
              </StaggerList>
            </CardContent>
          </Card>
          <Reveal delay={0.14}>
            <Card>
              <CardHeader>
                <CardTitle>你能获得什么</CardTitle>
                <CardDescription>更少的打扰，更可控的边界，更高质量的连接。</CardDescription>
              </CardHeader>
              <CardContent>
                <StaggerList className="list-stack" inView step={0.06}>
                  {benefits.map((item) => (
                    <StaggerItem key={item}>
                      <div className="lift-on-hover rounded-[var(--radius)] border border-border p-4 text-sm text-muted-foreground">
                        {item}
                      </div>
                    </StaggerItem>
                  ))}
                </StaggerList>
              </CardContent>
            </Card>
          </Reveal>
        </div>

        <div className="grid-2">
          <Card>
            <CardHeader>
              <CardTitle>你的使用流程</CardTitle>
            </CardHeader>
            <CardContent>
              <StaggerList className="list-stack" inView step={0.06}>
                {steps.map((item, index) => (
                  <StaggerItem key={item}>
                    <div className="lift-on-hover flex items-start gap-3 rounded-[var(--radius)] border border-border p-4 text-sm text-muted-foreground">
                      <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                        {index + 1}
                      </span>
                      <span className="leading-6">{item}</span>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerList>
            </CardContent>
          </Card>
          <Reveal delay={0.1} inView>
            <Card className="h-full">
              <CardHeader>
                <CardTitle>数字资产与筛选机制</CardTitle>
                <CardDescription>你的 Agent 会持续累积评分、完成度和被复用价值，但联系方式始终由你来决定是否开放。</CardDescription>
              </CardHeader>
              <CardContent className="page-stack">
                <p className="text-sm leading-7 text-muted-foreground">
                  在 A2A 中心统一查看你的 Agent 被询问情况与状态数据，并处理真人沟通请求。
                </p>
                <Link className="nav-link" href="/login">
                  登录后进入 A2A 中心
                </Link>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
