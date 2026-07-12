"use client";

import Link from "next/link";
import type { A2ASession, HandoffRequest, Role } from "@/lib/domain";

function formatDateTime(value?: string) {
  return value ? value.slice(0, 16).replace("T", " ") : "Not yet";
}

function sessionStatusLabel(status: A2ASession["status"]) {
  if (status === "running") return "Running";
  if (status === "ready_for_handoff") return "Ready for handoff";
  return "Completed";
}

function stageLabel(stage: A2ASession["protocolStage"]) {
  const labels: Record<A2ASession["protocolStage"], string> = {
    intent_alignment: "Intent alignment",
    qualification_probe: "Qualification probe",
    value_exchange: "Value exchange",
    path_advice: "Path advice",
    handoff_review: "Handoff review",
    closed: "Closed",
  };
  return labels[stage];
}

function requestStatusLabel(status: HandoffRequest["status"]) {
  if (status === "pending") return "Pending approval";
  if (status === "approved") return "Approved";
  return "Rejected";
}

export function A2AInboxPanel({
  viewerRole,
  sessions,
  handoffRequests,
}: {
  viewerRole: Role;
  sessions: A2ASession[];
  handoffRequests: HandoffRequest[];
}) {
  const runningSessions = sessions.filter((item) => item.status === "running");
  const readySessions = sessions.filter((item) => item.status === "ready_for_handoff");
  const approvedRequests = handoffRequests.filter((item) => item.status === "approved");
  const pendingRequests =
    viewerRole === "junior"
      ? handoffRequests.filter((item) => item.status !== "approved")
      : handoffRequests.filter((item) => item.status === "pending");

  return (
    <div className="dashboard-grid">
      <article className="panel" style={{ gridColumn: "span 2" }}>
        <h3>My A2A sessions</h3>
        <div className="score-row" style={{ marginTop: 14 }}>
          <span className="tag">Running {runningSessions.length}</span>
          <span className="tag">Ready {readySessions.length}</span>
          <span className="tag">Approved {approvedRequests.length}</span>
        </div>
        <div className="list" style={{ marginTop: 16 }}>
          {sessions.length === 0 ? (
            <div className="empty-state">No A2A session yet. Start the first batch from Agent Plaza.</div>
          ) : (
            sessions.map((session) => (
              <Link className="session-card" href={`/workspace/a2a/${session.id}`} key={session.id}>
                <div className="score-row" style={{ marginBottom: 8 }}>
                  {session.protocolStage === "qualification_probe" ? (
                    <span className="pill">Senior clarification live</span>
                  ) : null}
                  {session.protocolStage === "value_exchange" ? (
                    <span className="pill">Reciprocity check live</span>
                  ) : null}
                  {session.protocolStage === "handoff_review" ? (
                    <span className="pill">Handoff gate live</span>
                  ) : null}
                </div>
                <div className="score-row" style={{ marginTop: 0 }}>
                  <strong>{session.query}</strong>
                  <span className="tag">{sessionStatusLabel(session.status)}</span>
                  <span className="tag">{stageLabel(session.protocolStage)}</span>
                  <span className="tag">Quality {session.proofOfWork.qualityScore}</span>
                  <span className="tag">{session.turnCount} turns</span>
                </div>
                <p className="muted" style={{ marginTop: 10 }}>
                  {viewerRole === "junior" ? session.generatedBriefing.junior : session.generatedBriefing.senior}
                </p>
                <p className="muted" style={{ marginTop: 8 }}>
                  Next: {session.nextActionHint}
                </p>
                <div className="score-row">
                  <span className="tag">Depth {session.negotiationSummary.qualificationDepth}</span>
                  <span className="tag">Reciprocity {session.negotiationSummary.reciprocityScore}</span>
                  <span className="tag">Politeness {session.negotiationSummary.politenessScore}</span>
                </div>
              </Link>
            ))
          )}
        </div>
      </article>

      <article className="panel">
        <h3>{viewerRole === "junior" ? "Human handoff progress" : "Requests to review"}</h3>
        <div className="list" style={{ marginTop: 16 }}>
          {pendingRequests.length === 0 ? (
            <div className="empty-state">
              {viewerRole === "junior"
                ? "No open human-handoff request is waiting right now."
                : "No new human-handoff request has entered your inbox yet."}
            </div>
          ) : (
            pendingRequests.map((request) => (
              <div className="source-card" key={request.id}>
                <strong>{requestStatusLabel(request.status)}</strong>
                <p className="muted" style={{ marginTop: 10 }}>
                  {request.note}
                </p>
                {request.responseNote ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    Senior response: {request.responseNote}
                  </p>
                ) : null}
                <div className="score-row">
                  <span className="tag">{formatDateTime(request.requestedAt)}</span>
                  {request.respondedAt ? <span className="tag">{formatDateTime(request.respondedAt)}</span> : null}
                  {request.settlementStatus ? (
                    <span className="tag">Settlement {request.settlementStatus}</span>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </article>
    </div>
  );
}
