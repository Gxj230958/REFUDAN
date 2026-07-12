import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AgentProfile, PrivacyTier } from "@/lib/domain";

type PrivacyPreviewMap = Record<PrivacyTier, AgentProfile>;

function tierLabel(tier: PrivacyTier) {
  if (tier === "public") return "公开层";
  if (tier === "handshake") return "握手层";
  return "引荐后解锁";
}

function tierDescription(tier: PrivacyTier) {
  if (tier === "public") {
    return "只展示能力标签、少量证据片段和高层路径概览，适合在广场里完成初步筛选。";
  }
  if (tier === "handshake") {
    return "在建立初步意向后，开放脱敏项目总结、更多证据和更清晰的路径线索。";
  }
  return "仅在真人引荐通过后开放，更完整的证据、路径细节和联系方式会在这一层可见。";
}

export function PrivacyVaultPreview({ previews }: { previews: PrivacyPreviewMap }) {
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      {(Object.entries(previews) as Array<[PrivacyTier, AgentProfile]>).map(([tier, item]) => (
        <Card key={tier}>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{tierLabel(tier)}</Badge>
              <Badge>{item.sourceAccounts.length} 个来源</Badge>
              <Badge>{item.evidence.length} 条证据</Badge>
              <Badge>{item.experienceTimeline.length} 段经历</Badge>
            </div>
            <div className="space-y-2">
              <CardTitle>{tierLabel(tier)}</CardTitle>
              <CardDescription>{tierDescription(tier)}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-[var(--radius)] border border-border bg-secondary/40 p-4">
              <div className="text-sm font-medium">当前可见摘要</div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.summary}</p>
            </div>

            <div className="grid gap-4">
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见目标愿景</div>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.targetVision || "暂未填写。"}</p>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见来源</div>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {item.sourceAccounts.length === 0 ? (
                    <p>当前层级还没有可展示的来源。</p>
                  ) : (
                    item.sourceAccounts.map((source) => (
                      <p key={`${tier}-${source.id}`}>
                        {source.platform}：{source.url}
                      </p>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见证据</div>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {item.evidence.length === 0 ? (
                    <p>这一层暂时没有可展示的证据。</p>
                  ) : (
                    item.evidence.map((evidence, index) => <p key={`${tier}-evidence-${index}`}>{evidence}</p>)
                  )}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见经历时间轴</div>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {item.experienceTimeline.length === 0 ? (
                    <p>当前层级尚未开放更多经历细节。</p>
                  ) : (
                    item.experienceTimeline.map((event) => (
                      <p key={`${tier}-${event.id}`}>
                        {event.title} / {event.organization} / {event.summary}
                      </p>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见技能图谱</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.skillGraph.length === 0 ? (
                    <span className="text-sm text-muted-foreground">当前层级尚未开放技能节点。</span>
                  ) : (
                    item.skillGraph.map((node) => (
                      <Badge key={`${tier}-${node.id}`} variant="outline">
                        {node.label}
                      </Badge>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见人格风格</div>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.persona.citationStyle}</p>
                {item.persona.suggestedOpeners.length > 0 ? (
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    {item.persona.suggestedOpeners.map((opener) => (
                      <p key={`${tier}-${opener}`}>{opener}</p>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">可见徽章</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.badges.length === 0 ? (
                    <span className="text-sm text-muted-foreground">这一层暂无可见徽章。</span>
                  ) : (
                    item.badges.map((badge) => (
                      <Badge key={`${tier}-${badge}`} variant="outline">
                        {badge}
                      </Badge>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">联系方式开放结果</div>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {Object.keys(item.contactUnlock).length === 0 ? (
                    <p>这一层不会展示真实联系方式。</p>
                  ) : (
                    Object.entries(item.contactUnlock).map(([key, value]) => (
                      <p key={`${tier}-${key}`}>
                        {key}：{value}
                      </p>
                    ))
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
