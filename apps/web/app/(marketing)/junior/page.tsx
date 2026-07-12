import { RoleEntryActions } from "@/components/role-entry-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Reveal, StaggerItem, StaggerList } from "@/components/ui/reveal";

const benefits = [
  "系统缩小范围，不再盲目搜找",
  "看到推荐解释，寻找合适对象",
  "批量 A2A 交流，高效获取信息",
];

const steps = [
  "建档：填写学校、专业、目标，并提交 GitHub / 小红书链接。",
  "匹配：系统根据路径相似度、关键词、完成度和评分给出推荐。",
  "A2A：你的 Agent 先和学长 Agent 做多轮高质量交流。",
  "真人沟通：确认值得继续，再发起真人引荐请求。",
];

export const metadata = {
  title: "REFUDAN｜学弟入口",
};

export default function JuniorEntryPage() {
  return (
    <section className="page-section">
      <div className="page-stack">
        <div className="hero-panel">
          <Card>
            <CardContent className="p-8">
              <StaggerList className="page-stack" delayChildren={0.05}>
                <StaggerItem>
                  <Badge className="w-fit" variant="outline">
                    junior
                  </Badge>
                </StaggerItem>
                <StaggerItem>
                  <h1 className="hero-title">降低真人社交成本，快速匹配合适的学长</h1>
                </StaggerItem>
                <StaggerItem>
                  <p className="hero-copy">
                    REFUDAN 会先替你完成信息过滤、路径比对和礼貌探测，把有限的主动联系机会留给高匹配对象。
                  </p>
                </StaggerItem>
                <StaggerItem>
                  <RoleEntryActions
                    primaryHref="/register?role=junior"
                    primaryClassName="bg-card text-primary border-border hover:bg-card hover:text-primary cta-sheen"
                    primaryLabel="注册账号"
                    primaryVariant="outline"
                    role="junior"
                    secondaryHref="/login"
                    secondaryLabel="已有账号，去登录"
                  />
                </StaggerItem>
              </StaggerList>
            </CardContent>
          </Card>
          <Reveal delay={0.12}>
            <Card>
              <CardHeader>
                <CardTitle>我们能提供什么</CardTitle>
                <CardDescription>更节制、更高效的校园需求性社交</CardDescription>
              </CardHeader>
              <CardContent>
                <StaggerList className="list-stack" inView>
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

        <div className="page-stack">
          <Card>
            <CardHeader>
              <CardTitle>你的使用流程</CardTitle>
            </CardHeader>
            <CardContent>
              <StaggerList className="list-stack" inView>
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
        </div>
      </div>
    </section>
  );
}
