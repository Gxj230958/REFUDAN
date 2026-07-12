"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Role, ViewerUser } from "@/lib/domain";

export function ViewerSwitcher({
  currentViewerId,
  viewers,
}: {
  currentViewerId: string;
  viewers: ViewerUser[];
}) {
  const router = useRouter();
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function switchViewer(input: { viewerId?: string; role?: Role }) {
    const targetId = input.viewerId || input.role || "";
    setSwitchingTo(targetId);
    setMessage("");

    try {
      const response = await fetch("/api/viewer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(input),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        router.refresh();
      } else {
        setMessage(data.error || "切换当前视角失败，请稍后重试。");
      }
    } finally {
      setSwitchingTo(null);
    }
  }

  return (
    <div>
      <div className="button-row">
        <button
          className="primary-button"
          disabled={switchingTo !== null}
          onClick={() => void switchViewer({ role: "junior" })}
          type="button"
        >
          {switchingTo === "junior" ? "进入中..." : "我是学弟"}
        </button>
        <button
          className="secondary-button"
          disabled={switchingTo !== null}
          onClick={() => void switchViewer({ role: "senior" })}
          type="button"
        >
          {switchingTo === "senior" ? "进入中..." : "我是学长"}
        </button>
      </div>
      <div className="list" style={{ marginTop: 16 }}>
        {viewers.map((viewer) => {
          const isActive = viewer.id === currentViewerId;
          return (
            <button
              className="source-card"
              disabled={switchingTo !== null}
              key={viewer.id}
              onClick={() => void switchViewer({ viewerId: viewer.id })}
              style={{
                textAlign: "left",
                cursor: "pointer",
                outline: isActive ? "2px solid rgba(139, 46, 31, 0.35)" : "none",
              }}
              type="button"
            >
              <div className="score-row" style={{ marginTop: 0 }}>
                <strong>{viewer.displayName}</strong>
                <span className="tag">{viewer.role === "junior" ? "学弟" : "学长"}</span>
                {isActive ? <span className="tag">当前视角</span> : null}
              </div>
              <p className="muted" style={{ marginTop: 10 }}>
                {viewer.school} / {viewer.major} / {viewer.email}
              </p>
            </button>
          );
        })}
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
