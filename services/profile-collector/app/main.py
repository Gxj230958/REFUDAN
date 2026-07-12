import argparse
import json
import os
import re
import sys
from dataclasses import dataclass
from html import unescape
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen


USER_AGENT = "REFUDAN-collector/0.1"
GITHUB_API_VERSION = "2022-11-28"


def env_flag(name: str) -> bool:
    value = os.environ.get(name, "").strip().lower()
    return value in {"1", "true", "yes", "on"}


def github_token() -> str | None:
    token = os.environ.get("REFUDAN_GITHUB_TOKEN") or os.environ.get("GITHUB_TOKEN")
    cleaned = token.strip() if token else ""
    return cleaned or None


def github_headers(accept: str) -> dict[str, str]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": accept,
    }
    token = github_token()
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["X-GitHub-Api-Version"] = GITHUB_API_VERSION
    return headers


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def unique(items: list[str]) -> list[str]:
    seen: list[str] = []
    for item in items:
        cleaned = item.strip()
        if cleaned and cleaned not in seen:
            seen.append(cleaned)
    return seen


def compact_text(text: str) -> str:
    return re.sub(r"\s+", " ", unescape(text)).strip()


def truncate_text(text: str, limit: int = 140) -> str:
    cleaned = compact_text(text)
    if len(cleaned) <= limit:
        return cleaned
    return f"{cleaned[: limit - 3].rstrip()}..."


def fetch_text(url: str) -> str | None:
    try:
        request = Request(
            url,
            headers=github_headers("text/html,application/json;q=0.9,*/*;q=0.8"),
        )
        with urlopen(request, timeout=10) as response:
            return response.read().decode("utf-8", errors="ignore")
    except (HTTPError, URLError, TimeoutError):
        return None


def fetch_json(url: str) -> dict[str, Any] | list[dict[str, Any]] | None:
    try:
        request = Request(
            url,
            headers=github_headers("application/vnd.github+json"),
        )
        with urlopen(request, timeout=10) as response:
            return json.loads(response.read().decode("utf-8", errors="ignore"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError):
        return None


def extract_between(text: str, pattern: str) -> list[str]:
    return [compact_text(match) for match in re.findall(pattern, text, re.IGNORECASE | re.DOTALL)]


@dataclass
class GitHubSignals:
    username: str
    profile_name: str
    bio: str
    followers: int
    following: int
    repo_count: int
    languages: list[str]
    topics: list[str]
    pinned_repos: list[str]
    repo_names: list[str]
    repo_descriptions: list[str]
    repo_highlights: list[str]
    starred_repos: list[str]
    recent_events: list[str]
    organizations: list[str]
    readme_excerpt: str
    activity_hint: str
    collection_mode: str
    url: str


@dataclass
class GitHubApiSnapshot:
    user: dict[str, Any] | None
    repos: list[dict[str, Any]]
    starred: list[dict[str, Any]]
    events: list[dict[str, Any]]
    orgs: list[dict[str, Any]]


def extract_github_username(url: str) -> str | None:
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    if "github.com" not in parsed.netloc.lower():
        return None
    parts = [part for part in parsed.path.split("/") if part]
    return parts[0] if parts else None


def parse_github_html(username: str, html: str, profile_url: str) -> GitHubSignals:
    title_match = re.search(r"<title>\s*(.*?)\s*·\s*GitHub", html, re.IGNORECASE | re.DOTALL)
    profile_name = compact_text(title_match.group(1)) if title_match else username

    bio_match = re.search(
        r'<div[^>]+class="[^"]*p-note[^"]*"[^>]*>\s*<div[^>]*>(.*?)</div>',
        html,
        re.IGNORECASE | re.DOTALL,
    )
    bio = compact_text(re.sub(r"<[^>]+>", " ", bio_match.group(1))) if bio_match else ""

    followers_match = re.search(r'href="/%s\?tab=followers"[^>]*>\s*<span[^>]*>([\d,]+)' % re.escape(username), html)
    following_match = re.search(r'href="/%s\?tab=following"[^>]*>\s*<span[^>]*>([\d,]+)' % re.escape(username), html)
    repo_count_match = re.search(r'href="/%s\?tab=repositories"[^>]*>\s*<span[^>]*>([\d,]+)' % re.escape(username), html)

    pinned_repos = unique(
        extract_between(
            html,
            r'data-hovercard-type="repository"[^>]*href="/%s/([^"/]+)"' % re.escape(username),
        )
    )[:6]

    readme_lines = extract_between(
        html,
        r'<article[^>]*markdown-body[^>]*>(.*?)</article>',
    )
    readme_excerpt = ""
    if readme_lines:
        readme_excerpt = compact_text(re.sub(r"<[^>]+>", " ", readme_lines[0]))[:280]

    topics = unique(
        extract_between(
            html,
            r'data-octo-click="topic_click"[^>]*>\s*([^<]+?)\s*</a>',
        )
    )[:8]

    activity_hint = "Public profile fetched from GitHub HTML."

    return GitHubSignals(
        username=username,
        profile_name=profile_name,
        bio=bio,
        followers=int((followers_match.group(1) if followers_match else "0").replace(",", "")),
        following=int((following_match.group(1) if following_match else "0").replace(",", "")),
        repo_count=int((repo_count_match.group(1) if repo_count_match else "0").replace(",", "")),
        languages=[],
        topics=topics,
        pinned_repos=pinned_repos,
        repo_names=[],
        repo_descriptions=[],
        repo_highlights=[],
        starred_repos=[],
        recent_events=[],
        organizations=[],
        readme_excerpt=readme_excerpt,
        activity_hint=activity_hint,
        collection_mode="html_seed",
        url=profile_url,
    )

def fetch_github_api_snapshot(username: str) -> GitHubApiSnapshot:
    user_json = fetch_json(f"https://api.github.com/users/{username}")
    repos_json = fetch_json(f"https://api.github.com/users/{username}/repos?sort=updated&per_page=12")
    starred_json = fetch_json(f"https://api.github.com/users/{username}/starred?per_page=6")
    events_json = fetch_json(f"https://api.github.com/users/{username}/events/public?per_page=8")
    orgs_json = fetch_json(f"https://api.github.com/users/{username}/orgs?per_page=6")

    return GitHubApiSnapshot(
        user=user_json if isinstance(user_json, dict) else None,
        repos=repos_json if isinstance(repos_json, list) else [],
        starred=starred_json if isinstance(starred_json, list) else [],
        events=events_json if isinstance(events_json, list) else [],
        orgs=orgs_json if isinstance(orgs_json, list) else [],
    )


def build_api_only_github_base(
    username: str,
    profile_url: str,
    snapshot: GitHubApiSnapshot,
) -> GitHubSignals | None:
    if not snapshot.user and not snapshot.repos and not snapshot.events and not snapshot.orgs:
        return None

    profile_name = compact_text(str((snapshot.user or {}).get("name") or username))
    bio = compact_text(str((snapshot.user or {}).get("bio") or ""))
    followers = int((snapshot.user or {}).get("followers") or 0)
    following = int((snapshot.user or {}).get("following") or 0)
    repo_count = int((snapshot.user or {}).get("public_repos") or len(snapshot.repos))

    languages: list[str] = []
    topics: list[str] = []
    repo_names: list[str] = []
    organizations: list[str] = []

    for repo in snapshot.repos[:10]:
        name = compact_text(str(repo.get("name") or ""))
        if name:
            repo_names.append(name)
        language = compact_text(str(repo.get("language") or ""))
        if language:
            languages.append(language)
        for topic in repo.get("topics") or []:
            if isinstance(topic, str):
                topics.append(compact_text(topic))

    for org in snapshot.orgs[:6]:
        login = compact_text(str(org.get("login") or ""))
        if login:
            organizations.append(login)

    readme_excerpt = ""
    readme_candidates = unique([username, *repo_names[:4]])
    for repo_name in readme_candidates:
        readme_candidate = fetch_text(
            f"https://raw.githubusercontent.com/{username}/{repo_name}/HEAD/README.md"
        )
        if readme_candidate:
            readme_excerpt = compact_text(readme_candidate)[:280]
            break

    api_only_pinned = unique(repo_names[:6])
    if not api_only_pinned and languages:
        api_only_pinned = unique(languages[:3])

    return GitHubSignals(
        username=username,
        profile_name=profile_name,
        bio=bio,
        followers=followers,
        following=following,
        repo_count=repo_count,
        languages=unique(languages)[:6],
        topics=unique(topics)[:8],
        pinned_repos=api_only_pinned,
        repo_names=repo_names[:8],
        repo_descriptions=[],
        repo_highlights=[],
        starred_repos=[],
        recent_events=[],
        organizations=unique(organizations)[:6],
        readme_excerpt=readme_excerpt,
        activity_hint="Public profile fetched from GitHub API only.",
        collection_mode="api_only",
        url=profile_url,
    )


def enrich_github_with_api(
    signals: GitHubSignals,
    snapshot: GitHubApiSnapshot | None = None,
) -> GitHubSignals:
    snapshot = snapshot or fetch_github_api_snapshot(signals.username)

    profile_name = signals.profile_name
    bio = signals.bio
    followers = signals.followers
    following = signals.following
    repo_count = signals.repo_count
    activity_hint = signals.activity_hint
    readme_excerpt = signals.readme_excerpt
    languages: list[str] = []
    topics = list(signals.topics)
    repo_names: list[str] = []
    repo_descriptions: list[str] = []
    repo_highlights: list[str] = []
    starred_repos: list[str] = []
    recent_events: list[str] = []
    organizations: list[str] = []

    if snapshot.user:
        profile_name = compact_text(str(snapshot.user.get("name") or profile_name or signals.username))
        bio = compact_text(str(snapshot.user.get("bio") or bio))
        followers = int(snapshot.user.get("followers") or followers or 0)
        following = int(snapshot.user.get("following") or following or 0)
        repo_count = int(snapshot.user.get("public_repos") or repo_count or 0)
        activity_hint = "Public profile fetched from GitHub API."

    if snapshot.repos:
        for repo in snapshot.repos[:10]:
            name = compact_text(str(repo.get("name") or ""))
            if name:
                repo_names.append(name)
            description = compact_text(str(repo.get("description") or ""))
            if description:
                repo_descriptions.append(description)
            language = compact_text(str(repo.get("language") or ""))
            if language:
                languages.append(language)
            for topic in repo.get("topics") or []:
                if isinstance(topic, str):
                    topics.append(compact_text(topic))
            stars = int(repo.get("stargazers_count") or 0)
            forks = int(repo.get("forks_count") or 0)
            updated_at = compact_text(str(repo.get("updated_at") or ""))[:10]
            if name:
                fragments = [name]
                if language:
                    fragments.append(language)
                if stars > 0:
                    fragments.append(f"{stars} star{'s' if stars != 1 else ''}")
                if forks > 0:
                    fragments.append(f"{forks} fork{'s' if forks != 1 else ''}")
                if updated_at:
                    fragments.append(f"updated {updated_at}")
                if description:
                    fragments.append(truncate_text(description, 90))
                repo_highlights.append(" | ".join(fragments))

        if not readme_excerpt and repo_names:
            readme_candidate = fetch_text(
                f"https://raw.githubusercontent.com/{signals.username}/{repo_names[0]}/HEAD/README.md"
            )
            if readme_candidate:
                readme_excerpt = compact_text(readme_candidate)[:280]

    if snapshot.starred:
        for repo in snapshot.starred[:6]:
            full_name = compact_text(str(repo.get("full_name") or ""))
            if full_name:
                starred_repos.append(full_name)

    if snapshot.events:
        for event in snapshot.events[:6]:
            event_type = compact_text(str(event.get("type") or ""))
            repo_name = compact_text(str((event.get("repo") or {}).get("name") or ""))
            if event_type and repo_name:
                recent_events.append(f"{event_type} on {repo_name}")
            elif event_type:
                recent_events.append(event_type)

    if snapshot.orgs:
        for org in snapshot.orgs[:6]:
            login = compact_text(str(org.get("login") or ""))
            if login:
                organizations.append(login)

    pinned_repos = signals.pinned_repos[:6] if signals.pinned_repos else unique(repo_names)[:6]
    collection_mode = "html_plus_api" if signals.collection_mode == "html_seed" else signals.collection_mode

    return GitHubSignals(
        username=signals.username,
        profile_name=profile_name,
        bio=bio,
        followers=followers,
        following=following,
        repo_count=repo_count,
        languages=unique(languages)[:6],
        topics=unique(topics)[:8],
        pinned_repos=pinned_repos,
        repo_names=unique(repo_names)[:8],
        repo_descriptions=unique(repo_descriptions)[:4],
        repo_highlights=unique(repo_highlights)[:6],
        starred_repos=unique(starred_repos)[:6],
        recent_events=unique(recent_events)[:6],
        organizations=unique(organizations)[:6],
        readme_excerpt=readme_excerpt,
        activity_hint=activity_hint,
        collection_mode=collection_mode,
        url=signals.url,
    )


def collect_github_signals(url: str) -> GitHubSignals | None:
    username = extract_github_username(url)
    if not username:
        return None
    html = None if env_flag("REFUDAN_GITHUB_DISABLE_HTML_FETCH") else fetch_text(f"https://github.com/{username}")
    snapshot = fetch_github_api_snapshot(username)

    if html:
        base = parse_github_html(username, html, url)
        return enrich_github_with_api(base, snapshot)

    api_base = build_api_only_github_base(username, url, snapshot)
    if not api_base:
        return None
    return enrich_github_with_api(api_base, snapshot)


def derive_skills_from_github(signals: GitHubSignals) -> list[str]:
    skills = [
        "project evidence",
        "public portfolio maintenance",
        "knowledge synthesis",
    ]
    language_map = {
        "python": "python engineering",
        "typescript": "typescript engineering",
        "javascript": "javascript engineering",
        "jupyter notebook": "research prototyping",
        "go": "backend systems",
        "rust": "systems programming",
        "java": "java engineering",
        "c++": "performance engineering",
    }
    for language in signals.languages:
        mapped = language_map.get(language.lower())
        if mapped:
            skills.append(mapped)
    if signals.repo_descriptions:
        combined = " ".join(signals.repo_descriptions).lower()
        if "model" in combined or "llm" in combined:
            skills.append("model experimentation")
        if "data" in combined:
            skills.append("data workflow design")
        if "web" in combined or "frontend" in combined:
            skills.append("product prototyping")
        if "api" in combined or "service" in combined:
            skills.append("service design")
        if "cli" in combined or "tool" in combined:
            skills.append("developer tooling")
    if signals.recent_events:
        skills.append("continuous public iteration")
    if signals.followers >= 100:
        skills.append("open-source credibility")
    return unique(skills)[:7]


def derive_topics_from_github(goal: str, target_vision: str, major: str, signals: GitHubSignals) -> list[str]:
    candidate_topics = [goal, target_vision, major]
    candidate_topics.extend(signals.topics)
    candidate_topics.extend(signals.languages)
    candidate_topics.extend(signals.pinned_repos[:2])
    candidate_topics.extend(signals.starred_repos[:2])
    candidate_topics.extend(signals.organizations[:2])
    return unique(candidate_topics)[:8]


def detect_path_themes(signals: GitHubSignals | None) -> list[str]:
    if not signals:
        return ["evidence organization", "goal reverse planning"]

    corpus = " ".join(
        [
            signals.bio,
            " ".join(signals.repo_names),
            " ".join(signals.repo_descriptions),
            " ".join(signals.topics),
            " ".join(signals.starred_repos),
            " ".join(signals.organizations),
            " ".join(signals.recent_events),
            signals.readme_excerpt,
        ]
    ).lower()

    themes: list[str] = []
    if any(word in corpus for word in ["llm", "model", "ml", "ai", "neural"]):
        themes.append("AI / model exploration")
    if any(word in corpus for word in ["infra", "kernel", "systems", "rust", "c++", "distributed"]):
        themes.append("systems and performance")
    if any(word in corpus for word in ["data", "analytics", "pipeline", "sql"]):
        themes.append("data workflows")
    if any(word in corpus for word in ["web", "frontend", "ui", "product"]):
        themes.append("product prototyping")
    if any(word in corpus for word in ["research", "paper", "benchmark", "experiment"]):
        themes.append("research iteration")
    if any(word in corpus for word in ["quant", "trading", "factor", "finance"]):
        themes.append("quant / finance exploration")
    if not themes:
        themes.append("public project accumulation")
    return unique(themes)[:3]


def experience_from_github(
    display_name: str,
    school: str,
    goal: str,
    target_vision: str,
    skills: list[str],
    topics: list[str],
    signals: GitHubSignals | None,
) -> list[dict[str, Any]]:
    current_summary = (
        f"Build a staged evidence base around {goal} and expose it to the agent graph."
        if not signals
        else f"{display_name} has {signals.repo_count} public repos and uses GitHub as a visible evidence layer for {goal}."
    )
    repo_focus = (
        "Turn the target vision into the next action layer for A2A guidance."
        if not signals
        else f"Use pinned repos and public README material to reverse-plan toward {target_vision}."
    )
    path_themes = detect_path_themes(signals)

    timeline = [
        {
            "id": f"{slugify(display_name)}-current",
            "title": f"{goal} preparation phase",
            "organization": school or "campus stage",
            "stage": "current",
            "startedAt": "2026-01",
            "summary": current_summary,
            "schoolTier": 5,
            "majorCluster": 4,
            "domain": 5 if "intern" in goal.lower() or "实习" in goal else 4,
            "organizationType": 2,
            "roleType": 3,
            "phase": 2,
            "skills": skills[:4],
            "outcomes": topics[:3],
        },
        {
            "id": f"{slugify(display_name)}-vision",
            "title": f"{target_vision} reverse planning",
            "organization": "REFUDAN Persona Builder",
            "stage": "future",
            "startedAt": "2027-01",
            "summary": repo_focus,
            "schoolTier": 4,
            "majorCluster": 4,
            "domain": 4,
            "organizationType": 4,
            "roleType": 4,
            "phase": 4,
            "skills": ["path planning", "priority judgment", "action design"],
            "outcomes": ["path tags", "ice-breaking briefing"],
        },
    ]

    if signals and signals.pinned_repos:
        timeline.insert(
            1,
            {
                "id": f"{slugify(display_name)}-github",
                "title": "GitHub public evidence archive",
                "organization": f"github.com/{signals.username}",
                "stage": "portfolio",
                "startedAt": "2025-01",
                "summary": signals.readme_excerpt or signals.activity_hint,
                "schoolTier": 4,
                "majorCluster": 4,
                "domain": 4,
                "organizationType": 3,
                "roleType": 4,
                "phase": 3,
                "skills": skills[:3],
                "outcomes": (signals.pinned_repos[:2] + path_themes)[:3],
            },
        )

    if signals and signals.recent_events:
        timeline.insert(
            2,
            {
                "id": f"{slugify(display_name)}-activity",
                "title": "Recent public activity pulse",
                "organization": "GitHub public events",
                "stage": "activity",
                "startedAt": "2026-03",
                "summary": " / ".join(signals.recent_events[:3]),
                "schoolTier": 4,
                "majorCluster": 4,
                "domain": 4,
                "organizationType": 3,
                "roleType": 3,
                "phase": 3,
                "skills": skills[:3],
                "outcomes": path_themes,
            },
        )

    if signals and signals.organizations:
        timeline.insert(
            1,
            {
                "id": f"{slugify(display_name)}-network",
                "title": "Open-source organization footprint",
                "organization": "GitHub organizations",
                "stage": "network",
                "startedAt": "2025-06",
                "summary": f"Visible across {', '.join(signals.organizations[:3])}, showing affiliation or ecosystem proximity.",
                "schoolTier": 4,
                "majorCluster": 4,
                "domain": 4,
                "organizationType": 3,
                "roleType": 3,
                "phase": 3,
                "skills": skills[:3],
                "outcomes": signals.organizations[:3],
            },
        )

    return timeline


def build_skill_graph(skills: list[str], topics: list[str], signals: GitHubSignals | None) -> list[dict[str, Any]]:
    graph = [
        {
            "id": f"skill-{index}-{slugify(label)}",
            "label": label,
            "kind": "skill",
            "weight": round(0.7 + index * 0.03, 2),
            "relations": topics[:3],
        }
        for index, label in enumerate(skills[:6])
    ]
    if signals:
        graph.extend(
            {
                "id": f"github-topic-{index}-{slugify(topic)}",
                "label": topic,
                "kind": "topic",
                "weight": round(0.63 + index * 0.02, 2),
                "relations": skills[:2],
            }
            for index, topic in enumerate(signals.topics[:4])
        )
        graph.extend(
            {
                "id": f"github-path-{index}-{slugify(topic)}",
                "label": topic,
                "kind": "path",
                "weight": round(0.61 + index * 0.02, 2),
                "relations": skills[:2] + topics[:1],
            }
            for index, topic in enumerate(detect_path_themes(signals)[:3])
        )
    return graph


def persona_from_sources(
    display_name: str,
    goal: str,
    warmth: int,
    ambition: int,
    github_signals: GitHubSignals | None,
) -> dict[str, Any]:
    archetype = "frontier explorer" if ambition >= 70 else "steady builder"
    if github_signals and github_signals.repo_count >= 10:
        archetype = "builder with public proof"

    tone = "warm, professional, and human" if warmth >= 60 else "clear, rational, and bounded"
    if github_signals and github_signals.followers >= 50:
        tone = "specific, credible, and evidence-backed"
    if github_signals and github_signals.recent_events:
        tone = f"{tone}; grounded in recent public work"

    openers = [
        f"If we split '{goal}' into the next 8 weeks, which move should be validated first?",
        "Would you rather see the most similar path first, or a useful branch-path contrast?",
    ]
    if github_signals and github_signals.pinned_repos:
        openers.insert(
            0,
            f"Which one of {display_name}'s public projects best proves readiness for the next step?",
        )
    if github_signals and github_signals.recent_events:
        openers.append(
            f"Which recent public action best signals {display_name}'s current trajectory shift?",
        )

    return {
        "archetype": archetype,
        "tone": tone,
        "suggestedOpeners": openers[:3],
    }


def build_signals(payload: dict[str, Any]) -> dict[str, Any]:
    display_name = payload.get("displayName", "Unknown User")
    school = payload.get("school", "")
    major = payload.get("major", "")
    goal = payload.get("goal", "")
    target_vision = payload.get("targetVision", "") or goal
    sources = payload.get("sources", [])
    axes = payload.get("personalityAxes", {})
    banned_topics = payload.get("bannedTopics", [])

    source_names = [source.get("platform", "source") for source in sources]
    source_summary = " + ".join(source_names) if source_names else "manual profile"
    warmth = int(axes.get("warmth", 60))
    ambition = int(axes.get("ambition", 70))

    github_source = next(
        (source for source in sources if source.get("platform") == "github" and source.get("url")),
        None,
    )
    github_signals = collect_github_signals(str(github_source.get("url"))) if github_source else None
    path_themes = detect_path_themes(github_signals)

    skills = [
        "path decomposition",
        "evidence synthesis",
        "question clarification",
        "explainable communication",
    ]
    if github_signals:
        skills.extend(derive_skills_from_github(github_signals))
    elif github_source:
        skills.append("project evidence")
    if any(source.get("platform") == "xiaohongshu" for source in sources):
        skills.append("social storytelling")
    skills = unique(skills)[:8]

    topics = (
        derive_topics_from_github(goal, target_vision, major, github_signals)
        if github_signals
        else unique([goal, target_vision, major, "campus path decision"])
    )

    evidence = [
        f"{display_name} authorized import from {source_summary}",
        f"school / major: {school} / {major}",
        f"target vision: {target_vision}",
    ]
    if github_signals:
        evidence.extend(
            unique(
                [
                    f"github profile: {github_signals.url}",
                    f"github followers / repos: {github_signals.followers} / {github_signals.repo_count}",
                    f"pinned repos: {', '.join(github_signals.pinned_repos[:3])}" if github_signals.pinned_repos else "",
                    f"languages: {', '.join(github_signals.languages[:4])}" if github_signals.languages else "",
                    f"organizations: {', '.join(github_signals.organizations[:3])}" if github_signals.organizations else "",
                    f"recent activity: {'; '.join(github_signals.recent_events[:3])}" if github_signals.recent_events else "",
                    f"repo highlights: {'; '.join(github_signals.repo_highlights[:3])}" if github_signals.repo_highlights else "",
                    github_signals.readme_excerpt,
                ]
            )[:5]
        )

    experience_timeline = experience_from_github(
        display_name,
        school,
        goal,
        target_vision,
        skills,
        topics,
        github_signals,
    )
    skill_graph = build_skill_graph(skills, topics, github_signals)
    persona_hint = persona_from_sources(display_name, goal, warmth, ambition, github_signals)

    summary = (
        f"{display_name}'s agent is generated from {source_summary} and manual profile inputs, with an active focus on {goal} and {target_vision}."
        if not github_signals
        else f"{display_name}'s agent blends GitHub public evidence, manual profile inputs, and goal tuning for {goal}, with a visible emphasis on {', '.join(path_themes)}."
    )

    debug = {
        "pythonCollectorEnabled": os.environ.get("REFUDAN_USE_PYTHON_COLLECTOR", "true"),
        "bannedTopics": banned_topics,
        "githubFetched": bool(github_signals),
        "sourceSummary": source_summary,
        "pathThemes": path_themes,
        "topicHighlights": topics[:6],
        "skillHighlights": skills[:6],
        "evidencePreview": evidence[:4],
        "personaSeed": {
            "archetype": persona_hint["archetype"],
            "tone": persona_hint["tone"],
            "suggestedOpeners": persona_hint["suggestedOpeners"],
        },
    }
    if github_signals:
        debug["githubProfile"] = {
            "username": github_signals.username,
            "profileName": github_signals.profile_name,
            "bio": github_signals.bio,
            "repoCount": github_signals.repo_count,
            "followers": github_signals.followers,
            "following": github_signals.following,
            "collectionMode": github_signals.collection_mode,
            "languages": github_signals.languages,
            "pinnedRepos": github_signals.pinned_repos,
            "topics": github_signals.topics[:6],
            "recentEvents": github_signals.recent_events,
            "starredRepos": github_signals.starred_repos,
            "organizations": github_signals.organizations,
            "repoHighlights": github_signals.repo_highlights,
            "activityHint": github_signals.activity_hint,
            "readmeExcerpt": github_signals.readme_excerpt,
        }

    return {
        "success": True,
        "signals": {
            "summary": summary,
            "evidence": evidence[:6],
            "topics": topics[:8],
            "skills": skills[:8],
            "experienceTimeline": experience_timeline,
            "skillGraph": skill_graph,
            "personaHint": persona_hint,
            "debug": debug,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="REFUDAN collector scaffold")
    parser.add_argument("--json-input", type=str, help="JSON payload from web bridge")
    parser.add_argument("--json-file", type=str, help="Path to JSON payload file")
    parser.add_argument("--json-output", action="store_true", help="Print machine-readable JSON")
    args = parser.parse_args()

    raw_payload = args.json_input
    if raw_payload == "-":
        raw_payload = sys.stdin.read()
    if args.json_file:
        with open(args.json_file, "r", encoding="utf-8-sig") as handle:
            raw_payload = handle.read()

    if not raw_payload:
        output = {"success": True, "message": "Collector scaffold is ready."}
        print(json.dumps(output, ensure_ascii=False))
        return 0

    payload = json.loads(raw_payload.lstrip("\ufeff"))
    output = build_signals(payload)
    print(json.dumps(output, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
