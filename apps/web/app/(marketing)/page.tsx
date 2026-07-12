import Link from "next/link";
import { ShieldCheck, Sparkles, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ParticleButton } from "@/components/ui/particle-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Reveal, StaggerItem, StaggerList } from "@/components/ui/reveal";

const features = [
  {
    title: "数字分身",
    description: "从 GitHub、小红书和结构化资料中抽取时间轴、技能图谱与 Persona Pack。",
    icon: Sparkles,
  },
  {
    title: "路径匹配",
    description: "先做画像召回，再做轨迹精排，把匹配的学长推到前面",
    icon: UsersRound,
  },
  {
    title: "隐私信任",
    description: "public / handshake / handoff_only 三层隐私保险箱",
    icon: ShieldCheck,
  },
];

const scenarios = [
  "升学 / 求职",
  "科研 / 竞赛",
  "项目 / 社团协作",
];

export const metadata = {
  title: "REFUDAN｜校园 Agent 导航平台",
};

export default function MarketingHomePage() {
  return (
    <>
      <section className="page-section">
        <div className="hero-panel">
          <Card>
            <CardContent className="p-8">
              <StaggerList className="page-stack" delayChildren={0.05}>
                <StaggerItem>
                  <Badge className="w-fit" variant="outline">
                    Campus-native Second Me
                  </Badge>
                </StaggerItem>
                <StaggerItem>
                  <h1 className="hero-title">让经历先开口，让Agent先破冰</h1>
                </StaggerItem>
                <StaggerItem>
                  <p className="hero-copy">
                    REFUDAN 面向校园里的高信息焦虑场景。你可以提交自己的公开资料链接并附带简单描述，系统生成专属 Agent，再围绕路径匹配、A2A 预沟通与真人引荐构建一条更高质量的社交链路
                  </p>
                </StaggerItem>
                <StaggerItem>
                  <div className="cta-row">
                    <ParticleButton asChild className="cta-sheen" size="lg" variant="outline">
                      <Link href="/register?role=junior">学弟/学妹入口</Link>
                    </ParticleButton>
                    <ParticleButton asChild className="cta-sheen" size="lg" variant="outline">
                      <Link href="/register?role=senior">学长入口</Link>
                    </ParticleButton>
                  </div>
                </StaggerItem>
                <StaggerItem>
                  <div className="tag-row">
                    {scenarios.map((item) => (
                      <Badge key={item} variant="outline">
                        {item}
                      </Badge>
                    ))}
                  </div>
                </StaggerItem>
              </StaggerList>
            </CardContent>
          </Card>
          <Reveal delay={0.12}>
            <Card>
              <CardHeader>
                <Badge className="w-fit" variant="outline">
                  核心机制
                </Badge>
                <CardTitle>从静态简历到动态 Agent</CardTitle>
                <CardDescription>在工作台构建你的专属agent</CardDescription>
              </CardHeader>
              <CardContent>
                <StaggerList className="list-stack" inView>
                  {features.map((feature) => {
                    const Icon = feature.icon;
                    return (
                      <StaggerItem key={feature.title}>
                        <div className="lift-on-hover flex gap-4 rounded-[var(--radius)] border border-border p-4">
                          <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius)] bg-secondary">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="grid gap-1">
                            <strong>{feature.title}</strong>
                            <p className="text-sm text-muted-foreground">{feature.description}</p>
                          </div>
                        </div>
                      </StaggerItem>
                    );
                  })}
                </StaggerList>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </section>

      <section className="page-section">
        <div className="page-stack">
          <Reveal inView>
            <div className="page-stack">
              <Badge className="w-fit" variant="outline">
                适用场景
              </Badge>
              <h2 className="section-title">先从最需要高质量经验交换的校园问题切入</h2>
              <p className="section-copy">聚焦升学 / 求职、科研 / 竞赛、项目 / 社团协作三类低风险高频场景</p>
            </div>
          </Reveal>
          <StaggerList className="grid-3" inView>
            {scenarios.map((item) => (
              <StaggerItem key={item}>
                <Card className="h-full" interactive>
                  <CardHeader>
                    <CardTitle>{item}</CardTitle>
                    <CardDescription>围绕建档、路径比对、A2A 和真人沟通请求形成完整闭环</CardDescription>
                  </CardHeader>
                </Card>
              </StaggerItem>
            ))}
          </StaggerList>
        </div>
      </section>

      <section className="page-section">
        <StaggerList className="grid-2" inView>
          <StaggerItem>
            <Card className="h-full" interactive>
              <CardHeader>
                <Badge className="w-fit" variant="outline">
                  学弟价值
                </Badge>
                <CardTitle>先过滤，再社交。</CardTitle>
                <CardDescription>避免效率低下的询问，先让 Agent 帮你缩小范围、核对背景、批量 A2A</CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline">
                  <Link href="/junior">查看学弟入口</Link>
                </Button>
              </CardContent>
            </Card>
          </StaggerItem>
          <StaggerItem>
            <Card className="h-full" interactive>
              <CardHeader>
                <Badge className="w-fit border-sky-100 bg-sky-50 text-[#0b1d37] dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100" variant="outline">
                  学长价值
                </Badge>
                <CardTitle>把经验变成数字资产</CardTitle>
                <CardDescription>构建你的数字分身，帮助“曾经的自己”</CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline">
                  <Link href="/senior">查看学长入口</Link>
                </Button>
              </CardContent>
            </Card>
          </StaggerItem>
        </StaggerList>
      </section>

      <section className="page-section">
        <Reveal inView>
          <Card>
            <CardHeader>
              <Badge className="w-fit" variant="outline">
                隐私与信任
              </Badge>
              <CardTitle>采集来自用户主动提交与显式授权</CardTitle>
              <CardDescription>在学长批准真人沟通后，解锁真实联系方式与更深层的身份信息</CardDescription>
            </CardHeader>
          </Card>
        </Reveal>
      </section>
    </>
  );
}
