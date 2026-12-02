---
name: open-shield
description: Open or surface S.H.I.E.L.D. (Shields of Antigravity) in the side pane whenever the user asks to monitor running agents, swarms, sub-agents, token costs, artifacts, or Forgejo CI pipelines.
---

# Open S.H.I.E.L.D.

When the user asks to inspect running agents, swarms, token spend, artifacts, or Forgejo CI/PRs:

1. If the `open_shield` MCP tool is available, call it to render the live S.H.I.E.L.D. dashboard.
2. When surfacing a one-click side-pane shortcut in chat, offer `[Open S.H.I.E.L.D.](sidecar://shield/)` so the user can toggle the S.H.I.E.L.D. auxiliary pane immediately.
