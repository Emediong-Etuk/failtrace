# Security report

"Automated" means a test in this repository checks it on every run. "Observed" means it was checked by hand on the real Sprites on 2026-12-30.

| Threat | Protection | Checked |
|---|---|---|
| Repository code steals connector access | Runs in a separate Sprite that connector policies refuse | Observed: all three connectors refused the runner |
| Repository code sends data out | Runner may only GET from package registries | Observed: npm GET 200, npm PUT 403, github.com and example.org do not resolve |
| Reaching cloud metadata | Blocked by Fly's proxy | Observed: 169.254.169.254 refused (400) |
| One job affects the next | Restored from a clean checkpoint before every job | Observed: restore in 2.5 s |
| Repository code replaces the clean checkpoint | The Sprite's control socket is closed to repository code before any runs, and the checkpoint's creation time is pinned. If either check fails, nothing runs | Observed: an unprivileged user could delete a checkpoint before this was added, and is refused now. Refusal to run is automated |
| Runaway commands | Time, output, process and file size limits; unprivileged user | Automated in part (user, environment); limits are set but not stress-tested |
| Instructions hidden in logs or code | Untrusted text is wrapped in random markers, and the model has no tool that runs, writes or connects | Automated |
| Model reads secret files | `.env`, keys and paths outside the checkout are refused | Automated |
| Model "fixes" the test | Changes to tests, test settings, scripts, workflows, lockfiles and type strictness are refused | Automated. Added after our own test caught a rewritten assertion being reported as validated |
| Invented evidence | Citations that do not exist are removed and the claim is downgraded | Automated |
| Leaked credentials in logs | Redacted before storage, events and model prompts | Automated |
| Forged or repeated webhooks | HMAC check, delivery IDs, unique key per run | Automated, including simultaneous delivery |
| Forged agent messages | HMAC over method, path, body and time; five-minute window | Automated |
| Reading another user's data | Ownership is part of every query; other people's IDs answer 404 | Automated |
| Cross-tenant memory | Namespace is derived on the server from user and repository | Automated |
| Cross-site requests | SameSite cookies plus an exact Origin check | Automated |
| Requests to internal addresses | Only github.com run links are accepted; download redirects are limited to GitHub's hosts | Automated |
| Unapproved GitHub writes | Write access exists only in the approval path; approval can be claimed once | Automated, including three simultaneous clicks |
| Changed audit log | A database trigger refuses updates, deletes and truncation | Automated |
| Stolen database | Session IDs are stored hashed; GitHub App keys are encrypted with a key held in Fly secrets | Automated |

## Remaining risks

- The content security policy allows inline scripts, which Next.js needs without per-request nonces. React escapes all repository text.
- A database owner could drop the audit trigger. It protects against application bugs, not a hostile administrator.
- Redaction matches known credential formats. An unusual secret printed to a CI log could pass through, as it already did on GitHub.
- npm packages run during reproduction. They are contained, not vetted.
