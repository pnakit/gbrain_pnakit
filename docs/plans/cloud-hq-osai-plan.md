# Cloud HQ + AI-Operated SaaS — `osAI` template / `osEnereg` instance (condensed plan)

> **Durable handoff copy.** This is the authoritative condensed plan for the multi-phase
> build of a persistent cloud HQ + lean, human-in-the-loop AI-operated SaaS. A new Claude Code
> session should **read this entire file first**, then read the grounding files listed under
> "First actions," before writing any code. Designed and approved in a prior planning session.

## First actions (hard gate, before any code)
1. Read this entire plan top to bottom.
2. Read these grounding files in `pnakit/gbrain_pnakit` to anchor integration points:
   `CLAUDE.md`, `src/core/operations.ts`, `src/core/engine.ts`, `src/core/minions/queue.ts`,
   `src/core/minions/handlers/shell.ts`, `src/commands/publish.ts`, `src/core/storage.ts`,
   `src/core/search/expansion.ts` (`sanitizeQueryForPrompt`/`sanitizeExpansionOutput`), and the
   `email-to-brain` recipe.
3. Only then scaffold. **Do not provision real infra or touch any account/secret — Phase 0 is
   the deterministic template only.**

Recommended session repo scope: `pnakit/osAI` (build target) + `pnakit/gbrain_pnakit` (upstream
additions + reference); optionally `pnakit/osEnereg` (Phase 1).

## Goal
One remotely accessible, **persistent** cloud HQ (iPhone/iPad/computer) running **multiple
Claude Code instances** for product dev AND a lean, human-in-the-loop **AI-operated SaaS**
(marketing, CRM, outreach, support). Build a reusable template repo **`pnakit/osAI`** that
instantiates per-business as **`pnakit/osEnereg`** (first instance, the Enereg business), fed
from Documents, Research, Gmail, Google Drive, and Enereg GitHub repos.

## What we're emulating (evidence-grounded posture)
No real SaaS is "fully" AI-run; the loud claims (Polsia, 11x, Klarna's walk-back, Anthropic's
own Project Vend) are cautionary tales. Benchmarks confirm the ceiling (TheAgentCompany 24%,
CRMArena-Pro ~35%, Gartner: 40%+ agentic projects cancelled by 2027). What works: a lean
operator automating narrow, verifiable functions, **writes single-threaded**, humans gating
irreversible actions, **"draft, human sends"** until evals earn more autonomy. Everything below
reflects **draft-first, gate-the-irreversible, automate-narrow, earn-autonomy-with-evals.**

## Architecture: three planes, one brain
1. **Interactive dev -> Claude Code** on the droplet: code-server (browser VS Code) + tmux over
   native `claude --worktree` isolation (`.worktreeinclude` seeds `.env`), plus Claude Code
   web/iOS/Android. On **Max**. Practical ceiling 2-4 parallel sessions; heavier fan-out goes to
   API/CMA, not more seats.
2. **Ops plane (hybrid), metered API lane:** Anthropic **Managed Agents (CMA)** = *hosted*
   runtime (cron, vaults, egress control, `always_ask` gates, webhooks, Outcomes/rubric-evals;
   billed at API rates; beta; **not ZDR/HIPAA-eligible**) for **customer-facing/high-stakes**
   work. **Self-hosted gbrain Minions** for **internal/deterministic** jobs (token-free shell
   jobs + autopilot sync/extract/embed). Distinct from the **Claude Agent SDK** (self-hosted lib
   that powers Claude Code) — use names precisely.
3. **Knowledge/memory -> gbrain** (Postgres + pgvector + MCP), shared. Claude Code via local
   stdio; CMA via authenticated Cloudflare Tunnel. gbrain stays off the agents' critical path.

## Two-brain / PII model
gbrain is single-brain-per-host by config; multiple brains coexist as **separate Postgres DBs**,
each fronted by its **own MCP process + bearer token + Cloudflare Tunnel route**. Per business
run **two**: a **Knowledge brain** (`enereg-knowledge`: docs/research/product knowledge;
**git-backed** in osEnereg -> `gbrain sync`; what untrusted-content + customer-facing agents
read) and a **PII/CRM vault** (`enereg-pii`: contacts, customer records, financials, raw comms;
**separate DB + own scoped token; NOT in git**; lives only in DB + append-only encrypted R2
backup; **kept out of CMA sessions**). Feeders enforce the split: general knowledge ->
Knowledge; anything personally identifying -> vault. No further function-based splitting. This
breaks the lethal trifecta at the data layer.

## osAI -> osEnereg
`pnakit/osAI` = GitHub **template** packaging the `cloud-hq/` kit (bootstrap, systemd,
governance, CMA scaffolding, deny-hook, observability), two-brain config templates,
identity/access templates, per-area `CLAUDE.md`, feeders, golden-eval templates.
`pnakit/osEnereg` = first instance generated from it (Enereg config + secret *references* + the
Knowledge brain markdown; **no PII vault content in this repo**).

## Knowledge ingestion (phased)
All sources -> markdown -> gbrain `importFromContent`/`sync`; PII routed to vault. **Ready now:**
Documents (md -> repo -> import), Research (+ `idea-ingest`), Gmail (`email-to-brain` recipe,
PII->vault). **New feeder:** Google Drive OAuth (Docs->md, PDF->text, Sheets->table).
**Deferred (Phase 4):** GitHub architecture feeder for `pnakit/enereg` + `pnakit/enereg-outreach`
(out of scope until added). Order: Documents+Research+Gmail -> Drive feeder -> GitHub feeder.

## Governance & guardrails (build BEFORE go-live — biggest gap)
Providers don't give you these. **Cost circuit breakers:** a gateway/proxy that **BLOCKS (not
alerts)** at hard daily+monthly dollar caps; per-agent budgets; `max_turns`+`max_budget_usd` on
every Agent-SDK loop (defaults unlimited); wall-clock timeout; **progress-based loop detector**
(kill on N tool calls with no state change); cap subagent fan-out (multi-agent ~15x tokens).
**Out-of-band kill switch** that halts all agents + **revokes creds**, outside the model,
auto-trips on spend velocity/error spike/anomalous volume. **Reversibility-based approval
gates:** hard-gate the irreversible few (send email, publish, spend, delete/bulk-write; ~0.8% of
actions); everything else runs under allowlist+budget+breaker; **dry-run/preview mandatory** for
outbound+bulk. **Eval-gated autonomy:** per function a golden set (~20-50 cases) + CI gate +
shadow mode before auto-execute; grade end-state not trajectory; reuse CMA Outcomes.
**Observability:** Claude Code/Agent SDK emit native OpenTelemetry -> self-hosted **Langfuse or
Arize Phoenix** on the droplet; alert on cost velocity, error/refusal rate, score drift.
**Liability grounding** (Moffatt v. Air Canada): customer-facing claims grounded in gbrain
retrieval, never free-generated; disclose AI. **Two-tier audit:** Tier-1 operational (tool
calls/tokens/IDs, no PII, kept) + Tier-2 content (PII, **deletable** on erasure). gbrain deletion
is hard-delete-by-slug today -> add **`delete_by_source_id`** (keyed off
`ingest_log.source_ref`). **CAN-SPAM gate** on every agent-sent email (physical address, working
unsubscribe, suppression check). Sign DPAs; opt out of training; keep regulated PII out of CMA.

## Two dashboards (the human-in-the-loop surface; Phase 3)
Presentation+control over existing data (OTel backend, two-tier audit, gbrain jobs/reports/pages,
CMA Outcomes/webhooks); served over the same Cloudflare Tunnel+Access; mobile-first; **HTML
rendered from markdown/Postgres via the `publish.ts` pattern** (storage stays markdown).
**(1) CEO cockpit:** KPI strip (research done, drafts created vs sent, comms+engagement, jobs
run/failed, eval pass-rate, spend vs cap, error/refusal rate) + activity feed with double-click
drill-to-trace (Langfuse/Phoenix). **(2) Decision dashboard:** live approval queue (`always_ask`,
drafts pending send, breaker trips, kill-switch events) each as a one-sentence Haiku exec-summary
blurb with approve/reject/edit inline, wiring back to CMA `always_ask` + the draft queue;
historic view with drill-down (audit-grade). Phase 2 uses Langfuse/Phoenix out-of-the-box; custom
dashboards in Phase 3.

## Budget model
June 15 2026 credit-pool change is real: headless `claude -p`/Agent-SDK gets a **capped pool
($100-200/mo on Max) with NO fallback** — hard-stops. So: **dev -> Max** (interactive,
flat-rate); **all ops -> direct API/CMA billing** + hard-blocking spend cap + the breakers above
(Anthropic per-workspace limits *do* enforce — use as backstop). **Route by difficulty +
cascade:** Haiku ($1/$5) volume/classification, Sonnet ($3/$15) default, Opus ($5/$25) hard dev,
Fable 5 ($10/$50) rare. Token-free Minions for deterministic work. Prompt caching (~90% off
reads) + Batch API (50% off) stack.

## Provider: DigitalOcean
Droplet for the HQ. **Official remote DO MCP** (OAuth, GA): `claude mcp add`, nothing
self-hosted, covers Droplets/Managed DBs/Networking/Spaces/Insights/App Platform — lets the agent
resize, snapshot/restore, manage DNS, provision the next instance. **99.99% SLA.** DO Managed
Postgres + Spaces available as managed fallbacks (default keeps lean Docker-Postgres-on-droplet +
Cloudflare R2). **Cloudflare** (Tunnel+Access+R2) is provider-independent and unchanged. DO MCP is
scoped with its own token; destructive infra (delete droplet/DB) goes through the approval gate +
deny-hook.

## Storage (VM is disposable)
Code -> GitHub (worktree + GitHub MCP). Brain markdown (long-term memory) -> GitHub private repo
(gbrain MCP, `brain-ops`). Index (chunks/embeddings/links/CRM trackers) -> Postgres+pgvector on
droplet, rebuildable via `gbrain sync`. Large binaries -> Cloudflare R2 (`storage.ts`+
`file-resolver.ts` keep git pointer). Canonical data off-box; losing the VM = re-provision +
restore. Base files stay **markdown**; HTML only at presentation layer.

## Security (lethal trifecta is the central threat)
Design = private data + untrusted content + external comms. Prompt injection is **not solved**
(EchoLeak, GitHub MCP exfil, GitLab Duo). **Break the trifecta structurally:** dual-LLM/quarantine
split (tool-less reader processes tainted input -> structured results to privileged actor) or
human gate on send; extend gbrain's `sanitizeQueryForPrompt`/`sanitizeExpansionOutput`. **Egress
allowlist** (default-deny outbound; CMA `networking:{type:"limited",allowed_hosts:[...]}`; disable
Markdown image auto-fetch). **MCP hardening:** gbrain MCP only via Cloudflare Tunnel+Access,
Streamable HTTP + OAuth 2.1/PKCE (SSE deprecated), token-scoped read-only, tool whitelisting,
output sanitization on free-text rows, Bearer token in CMA vault. **Secrets in vaults never in
prompts.** **Host:** Tailscale-only droplet (no public ports), `ufw` default-deny, SSH key-only,
`fail2ban`, non-root `claude` user, scoped sudoers, PreToolUse deny-hook (`rm -rf`/force-push/
`DROP`), least-privilege DB role (no DDL/DELETE to the agent).

## Resilience
Reboot is a non-event (persistent disk; `Restart=always`; ~30s). Brain markdown pushed to GitHub
continuously (branch protection -> revert bad page); binaries to R2 (versioned). Nightly
`pg_dump` to R2 with an **append-only token** (box can write, can't delete history) + DO daily
volume snapshots (agent can trigger/restore via DO MCP, deletes gated). Brain RPO~0, full-VM
RTO~30-60min. `gbrain doctor` cron + `repair-jsonb`. Checkpoint/resume long ops; **writes
single-threaded, extra agents read-only**. Decompose every ops job into short, checkpointed,
verifiable steps (METR time-horizon: success decays exponentially with length) — maps onto
Minions timeouts/child jobs/`child_done` + `max_turns` caps.

## Build sequence
- **Phase 0 — `osAI` template:** the `cloud-hq/` kit + two-brain config + identity/access
  templates + feeders + golden-eval templates into `pnakit/osAI`. **(Build this now.)**
- **Phase 1 — Dev HQ + osEnereg:** DO droplet + Tailscale + hardening; wire DO MCP connector
  (token-scoped); instantiate osAI -> osEnereg; stand up both brains (separate DBs, each
  MCP+token+Tunnel route); code-server; 2 Claude Code dev instances.
- **Phase 2 — Ingest ready sources + governance:** Documents+Research+Gmail (PII->vault); Minions
  worker + autopilot; token-free crons; nightly R2 backups (vault encrypted, append-only);
  `gbrain doctor`; **stand up cost gateway, kill switch, OTel->Langfuse/Phoenix, audit logging
  BEFORE any customer-facing agent**; then build Drive feeder.
- **Phase 3 — One customer-facing workflow on CMA, draft-first + dashboards:** pick one narrow
  function (support triage recommended); ship in shadow/"draft, human sends" behind golden evals
  + `always_ask` + vault + egress allowlist + webhooks, reading Knowledge brain (never raw PII);
  build CEO cockpit + decision dashboard; promote to auto-execute only when evals justify; expand
  function by function.
- **Phase 4 — GitHub code feeder + harden/scale:** once `pnakit/enereg`+`pnakit/enereg-outreach`
  scoped, run architecture feeder; restore drill; verify append-only backups; spend caps;
  compliance (DPAs, two-tier logging, `delete_by_source_id`, ZDR scoping); resize droplet via DO
  MCP or `gbrain migrate --to` managed Postgres.

## Phase 0 deliverables — build into `pnakit/osAI` (committed + pushed on the dev branch)
```
osAI/
  README.md                         RUNBOOK.md                 bootstrap.sh   # idempotent droplet provisioning
  cloud-hq/
    systemd/        # Restart=always units: gbrain-mcp-knowledge, gbrain-mcp-pii, gbrain-worker, autopilot, code-server, cost-gateway
    hooks/          # pretool-deny-hook.sh: rm -rf / force-push / DROP / destructive DO MCP infra calls
    governance/     # cost-gateway (HARD BLOCK at daily+monthly cap), kill-switch (halt + revoke creds),
                    #   agent-run wrapper (max_turns + max_budget_usd + timeout + progress loop-detector),
                    #   can-spam-gate, two-tier audit logging (Tier-1 no-PII / Tier-2 deletable)
    config/         # brain-knowledge.env.template, brain-pii.env.template (+ per-brain MCP behind own token + Tunnel route)
    identity/       # SOUL/USER/ACCESS_POLICY/HEARTBEAT templates + per-area CLAUDE.md
    feeders/        # import-docs, import-research, gmail (email-to-brain, PII->vault),
                    #   drive (OAuth; Docs/PDF/Sheets handlers + PII routing), github-arch (scaffolded, deferred)
    evals/          # golden-eval templates (~20-50 cases/function) + runner + CI gate
    observability/  # OTel -> self-hosted Langfuse/Phoenix wiring
```
Reuse existing gbrain primitives (Minions depth/child-cap/timeouts/cascade-kill/
`PROTECTED_JOB_NAMES`/idempotency/JSONL audit/`GBRAIN_ALLOW_SHELL_JOBS`; `sanitize*`;
`publish.ts`; `storage.ts`/`file-resolver.ts`) rather than reinventing. **Check in after the
foundational files (bootstrap + deny-hook + governance core + brain config templates) before
fleshing out feeders/evals/observability.**

## Separate PR against `pnakit/gbrain_pnakit`
Small upstream additions, as their own branch/PR (don't bundle into osAI): a `--brain`/profile
selector, per-token brain scoping, and `delete_by_source_id` (keyed off `ingest_log.source_ref`)
for GDPR-style "delete everything derived from this source." Add tests matching repo conventions.

## Remaining decisions (surface, don't assume)
Compliance posture (retention, any `self_hosted` CMA sandbox, PII retention/deletion); which
function to automate first (support triage recommended); alert channel for webhooks/breakers/
`gbrain doctor`; the autonomy line (which actions stay `always_ask` vs auto-execute + the eval
pass-rate threshold).
