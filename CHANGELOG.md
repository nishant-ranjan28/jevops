# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-12-28

Policy versions: PR risk 1.6.0, deployment gate 1.4.0, bug triage 1.2.0. Some changes that passed
before are now held or blocked.

### Added

- Per-repository policy: `.jevops.json` on the pull request's base branch can disable rules, change
  score thresholds and mark sensitive paths (`PR-REPO-001`).
- `npm run backtest -- owner/repo 20` reports what the policy would have said about recently merged
  pull requests, without writing anything.
- Copy a decision trace as Markdown or JSON from the trace drawer (#22).
- Dockerfile and `docker compose up` quickstart (#17).
- Bug triage rules, weights, thresholds and vetoes load from validated JSON (#48).
- Demo scenarios have keyboard shortcuts 1-5 (#49).

### Changed

- Live PR review takes file and line counts, tests and docs-only status from GitHub's file list
  instead of from the model. Auth, payment, migration and dependency paths can raise a flag but
  never lower one. Each correction is shown in the cockpit and the PR comment.
- Live PR review reads every changed file, up to GitHub's limit of 3000 (300 without a token), not
  only the first 100.
- Actions the app only simulates now show as `planned`, not `executed` or `queued`. Only the pull
  request comment is ever `executed`.

### Fixed

- PR risk and deployment gate passed (`SHIP` / `ALLOW`) when the model returned nothing usable.
  Defaulted fields now count as unknowns, and new rules `PR-PROC-003` and `DEP-PROC-002` hold the
  change when critical facts are unresolved.
- Bug triage no longer grades a report S4 when both its environment and customer impact are
  unknown; it is at least S3 / P2.
- The GitHub Action failed the check when one provider errored even though a backup model
  answered. It now warns. It still fails when every configured model fails.

### Security

- Live PR review blocks a pull request whose added lines carry a recognisable credential (rule
  `PR-SEC-006`), and redacts credentials from the text sent to a model provider. Only the files
  GitHub returns a patch for are scanned.
- Patched vulnerable framework and lint dependencies (#50).

## [0.2.0] - 2026-10-16

### Added

- Local model provider: `LLM_PROVIDER=ollama` runs JevOps on Ollama, LM Studio or a llama.cpp
  server with no account or key (`OLLAMA_MODEL`, `OLLAMA_BASE_URL`, optional `OLLAMA_API_KEY`).
  Setting `OLLAMA_MODEL` with a cloud key adds the local model as a standby (#16).
- Opt-in PR comment: with `JEVOPS_POST_PR_COMMENTS=1`, a write-capable `GITHUB_TOKEN` and the repo
  in `JEVOPS_COMMENT_REPOS`, a live PR review posts the decision on the pull request and edits
  the same comment on re-runs. A refused write shows as a `failed` action; the run completes (#21).
- GitHub Action (`action.yml`): `uses: nishant-ranjan28/jevops@<ref>` reviews the triggering pull
  request in CI, posts the same comment, writes the job summary, sets `stance`/`score`/... outputs,
  and fails the check at a chosen stance with `fail-on`. It reads the pull request through the
  API and never runs its code. This repository dogfoods it in `.github/workflows/jevops.yml` (#21).

### Changed

- PR risk policy v1.3.0: new fact `addressesSecurityIssue` and rule `PR-SEC-005`, so a change that
  fixes a vulnerability (SSRF, XSS, CVE, ...) requires a security review even when it touches no
  auth or crypto code (#42).

### Fixed

- The mock read keywords from a live pull request's patches, so test fixtures quoting migration
  text vetoed PRs with no migration, and Dependabot bumps were blocked. It now reads the title and
  description for claims and the changed file paths for structure. Pasted demos are unchanged (#42).

### Security

- The mock's number-extraction regexes had unbounded, overlapping quantifiers. A crafted 24k-character
  input (the `/api/analyze` limit) took 2-4.5 s of CPU per request, so the public demo could be
  tied up cheaply. The quantifiers are bounded; the same inputs now take milliseconds (#42).

## [0.1.1] - 2026-10-07

### Security

- `/api/analyze` ignored `LLM_PROVIDER=mock` when a request named a provider, and accepted any
  `model`, so a deployment with keys could be made to spend them. `LLM_PROVIDER=mock` is now a
  lock, request `provider`/`model` are ignored unless `ALLOW_CLIENT_PROVIDER_OVERRIDE=1`, and
  `/api/status` reports configured keys even in mock mode.

## [0.1.0] - 2026-10-07

First public release.

### Added

- Six-stage pipeline: input → LLM analysis → schema gate → Jev decision → action → LLM explanation.
- Three modes: PR Risk Analyzer, Bug Triage, Deployment Gate.
- Live PR review against public GitHub pull requests.
- OpenRouter and Groq providers with failover to a deterministic mock.
- Decision conflict banner, decision trace drawer, and five one-click demo scenarios.
- Apache-2.0 licence, contributing guide, code of conduct (Contributor Covenant 2.1), security policy.
- GitHub Actions CI (lint, typecheck, test, build), CodeQL, and Dependabot.
- Issue and pull request templates.
- README demo video, screenshots, and a hosted mock-only demo at <https://jevops.vercel.app>.

### Changed

- Node 24 is the minimum supported version.

### Fixed

- Jev's stance in the conflict banner rendered near-black on the dark background (#24).

[Unreleased]: https://github.com/nishant-ranjan28/jevops/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/nishant-ranjan28/jevops/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/nishant-ranjan28/jevops/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/nishant-ranjan28/jevops/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/nishant-ranjan28/jevops/releases/tag/v0.1.0
