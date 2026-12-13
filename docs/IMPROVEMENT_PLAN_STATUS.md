# Kranti Improvement Plan: status

Tracks the November 2026 Kranti Improvement Plan against the code. Update this file whenever an item changes. "Pending PR" means the change exists on a branch and is not merged.

Last checked: 4 December 2026. Fork merge state checked against GitHub. Production delivery remains unverified.

Owner decisions (27 November 2026): pilot in **Madhubani**, category **rural roads**, **no partner yet** (the plan says not to launch the pilot without one, so treat this as build-and-test only). Evidence will be **private**. The Grievance Officer page and moderator self-approval are **parked**. The incident report form is **paused** until a restricted review queue exists.

## Pillar 1: trust and safety (launch gate)

| Item | State |
|---|---|
| New issues and incident reports start as `pending_review` and stay out of public lists, search and sitemaps | Done |
| New petitions start as `pending_review`, with a reviewer queue and an audit record in one transaction | Merged into the linked fork (#279). Signed-in review and CIT production delivery remain unverified |
| Campaigns hidden until approved | Done. There is no way to approve a campaign yet |
| Moderation decisions logged, saved with the status change in one transaction | Done for issues |
| Remove hardcoded transparency numbers; show live counts | Done |
| Remove the fake "AI pre-audit" in the admin panel | Done |
| Remove AI moderation claims on `/moderation`, `/terms` and translations | Merged into the linked fork (#280). CIT production delivery remains unverified |
| Risk tiers and rejection reason templates in the moderator queue | Merged into the linked fork (#281). Tier B is guidance, not enforced; CIT production delivery remains unverified |
| Second reviewer or no self-approval rule | Not done. Needs a decision |
| Location fuzzing for public pins | Not done. Production `issues` has no coordinates attribute; check where coordinates are stored first |
| Original evidence private, public redacted copy only | Not done. The `evidence-files` bucket is disabled. See the design doc |
| Right of reply, report-a-post, rate limits | Not done |
| Incident report (Tier C) review queue | In the fork: creator-only report API, marked-moderator queue, and atomic restricted review. Intake remains paused. The current Appwrite report collection grants broad direct signed-in reads, so its access boundary and evidence storage need separate decisions before any release. |

## Pillar 2: legal alignment

| Item | State |
|---|---|
| Grievance Officer named with email on `/moderation` | Done. Needs owner confirmation |
| Dedicated Grievance Officer page, takedown form with acknowledgement and disposal clocks | Not done. Design in `CIVIC_ACTION_ENGINE_MIGRATION.md` |
| Appeal timelines match the cited rules | Needs legal review. Pages say 15 working days; the plan lists 24 hours and 7 days for the Grievance Officer |
| DPDP notice, consent, access, correction and erasure that work | Not done. Privacy page promises them |
| Terms and privacy reviewed by a lawyer | Not done |

## Pillar 3 and 4: Civic Action Engine and follow-up

Schema for the authority directory, filing record and case timeline is **applied** (`authorities`, `case_filings`, `case_events`, `issues.stage`). Code and screens are **not done**. Design: `docs/CIVIC_ACTION_ENGINE_MIGRATION.md`. Covers the authority directory, the filing record and reference number, complaint and RTI drafts, the 8-stage lifecycle, reminders, replies, verification, and duplicate merging.

## Pillar 5 and 6: pilot and engineering

| Item | State |
|---|---|
| Pilot district, category, partner | Madhubani and rural roads chosen on 27 November. No partner named; pilot launch remains on hold |
| Critical-path tests | 75+ test files, 138+ tests. Filing, follow-up and verification have none because they do not exist yet |
| Bounded pagination on public lists | Done |
| Hindi and English interface strings | Done (matching key sets) |
| Indexes for the main queries | Done (November 2026) |
| Impact dashboard of filed, replied and verified cases | Not done. Needs the engine first |

## Do not build yet (from the plan)

Native app, national coverage, auto-filing into government portals, AI verdicts on allegations, a public corruption category before moderation, legal review and a filing route exist, leaderboards and token rewards.
