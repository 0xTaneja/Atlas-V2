import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { CleanupDecision } from "../server/account-cleanup";

const labels: Record<string, string> = {
  "existing-manual-duplicate-test-decision":
    "Already marked duplicate/test in the preserved team assessments",
  "preserved-manual-curator-or-team-assessment":
    "Retained an existing curator/team assessment",
  "legacy-identity-still-needs-resolution":
    "Previously reviewed person; account link still needs review",
  "normalized-profile-formatting":
    "Trimmed formatting or deduplicated equivalent skill labels",
  "no-observed-tracked-space-relationship":
    "No recorded relationship to a tracked space in available evidence",
  "tracked-space-membership": "Current member/editor of a tracked space",
  "tracked-space-contribution":
    "Source-attributed contribution in a tracked space",
  "identity-needs-resolution": "Insufficient evidence to resolve the identity",
  "activity-outside-or-without-tracked-space-attribution":
    "Activity exists, but is outside or unattributed to tracked spaces",
  "resolved-unique-legacy-space-link":
    "Resolved a unique legacy space link with matching source profile",
  "shared-profile-multiple-accounts-needs-review":
    "Multiple accounts reference one profile; ownership needs review",
  "placeholder-test-or-automation-name-needs-review":
    "Name suggests a placeholder/test/automation account; unverified",
  "refreshed-source-name": "Refreshed name from the linked source profile",
  "consolidated-unique-legacy-space-link":
    "Moved the account link to its uniquely matched original Atlas profile",
  "preserved-alias-record":
    "Preserved as an alias with a link to the canonical record",
  "non-personal-space-actor":
    "Source identifies this actor as a DAO space, not a personal space",
  "profile-only-alias-of-linked-account":
    "Exact profile ID also exists on a single linked-account record",
  "resolved-source-account-profile":
    "Resolved a person profile through its explicit source account link",
  "account-not-returned-by-current-source":
    "Account ID not returned by the current source; cause unknown",
  "source-profile-link-changed-needs-review":
    "Source profile link changed; previous identity retained for review",
  "multiple-source-profiles-needs-review":
    "Account links point to different profiles; investigation required",
};
const escape = (s: unknown) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export async function writeCleanupReport(
  run: string,
  decisions: CleanupDecision[],
  counts: Record<string, number>,
  sourceAt: string,
  activityAt: string | null,
  applied: boolean,
) {
  const aliases = decisions.filter((d) => d.after.duplicateOf);
  const reasons = decisions
    .flatMap((d) => d.reasons)
    .reduce(
      (m, r) => ((m[r] = (m[r] ?? 0) + 1), m),
      {} as Record<string, number>,
    );
  const md = `# Atlas account cleanup — ${applied ? "applied" : "preview"}\n\nSource identities and complete tracked-space rosters checked: ${sourceAt}.\nContribution history remains the preserved ${activityAt} snapshot; this cleanup does not claim a full activity refresh.\n\n| Result | Records |\n|---|---:|\n| Main directory | ${counts.listed} |\n| Needs human review | ${counts.review} |\n| Archived, still accessible | ${counts.archived} |\n| All retained records | ${counts.records} |\n| Newly discovered through current rosters | ${counts.addedFromRoster} |\n\n## Changes\n\n- Preserved all 1,078 original V2 record IDs, every activity/proposal, and existing reviewer assessments.\n- Retained prior human curator/team assessments, including inactivity. No new human/bot/Sybil verdict was assigned.\n- Required a resolved profile plus tracked-space participation for other directory entries. Missing avatars do not exclude people.\n- Preserved aliases and their former IDs; source-account event IDs did not change.\n- Normalized whitespace and repeated equivalent skills where present.\n- Added directory/review/archive filters; exact-source identity cleanup is reapplied by future syncs.\n\n## Identity consolidations\n\n${aliases.map((d) => `- **${d.name.replaceAll("*", "")}**: \`${d.curatorId}\` → \`${d.after.duplicateOf}\`. ${d.reasons.map((r) => labels[r] ?? r).join("; ")}.`).join("\n")}\n\n## Human review priorities\n\n1. Inspect shared-profile groups: these accounts remain separate; common profile IDs are not treated as proof of one person.\n2. Confirm test/placeholder/automation candidates using source history and team knowledge. Name-based flags only move records to review.\n3. Check source-missing accounts and unresolved legacy links. A missing account is not evidence of inactivity or abuse.\n4. Decide whether contributors outside the current 15 spaces belong in the main directory.\n\n| Finding (categories can overlap) | Records |\n|---|---:|\n${Object.entries(
    reasons,
  )
    .map(([r, n]) => `| ${labels[r] ?? r} | ${n} |`)
    .join(
      "\n",
    )}\n\n## Review files and backup\n\n- [Searchable human review](review.html) includes every record, explanations, account IDs, and before/after fields.\n- [Spreadsheet](review.csv) contains all records and reason codes.\n- [Exact decisions](decisions.json) contains complete before/after curator records.\n- \`before-*.json\` files preserve the original cache, database snapshot, annotations, audit history, accounts, migration and history cursor. SHA-256 checksums are in \`manifest.json\`.\n- Backups contain private team assessments. They are under Vite's denied data directory. No authentication secrets or session tokens were copied.\n\n## Restore\n\nFrom Atlas-V2:\n\n\`\`\`bash\nnode --import tsx scripts/cleanup-accounts.ts restore '${run}'\n\`\`\`\n\nThe restore checks backup hashes, current snapshot and reviewer revisions before acting. It refuses to overwrite later syncs or reviewer changes. It restores data and disables recurring cleanup; the selector hides automatically when no cleanup fields remain. Existing reviews are never rewritten by this utility.\n`;
  await writeFile(resolve(run, "REPORT.md"), md, { mode: 0o600 });
  const rows = decisions
    .map(
      (d) =>
        `<details class="record" data-state="${d.state}" data-search="${escape([d.name, d.curatorId, ...d.after.accountIds, ...d.reasons.map((r) => labels[r] ?? r)].join(" ").toLowerCase())}"><summary><b>${escape(d.name)}</b><span>${escape(d.state)}</span></summary><p>${d.reasons.map((r) => escape(labels[r] ?? r)).join("<br>")}</p><dl><dt>Record ID</dt><dd>${escape(d.curatorId)}</dd><dt>Account IDs</dt><dd>${escape(d.after.accountIds.join(", ") || "Unresolved")}</dd><dt>Canonical record</dt><dd>${escape(d.after.duplicateOf || "—")}</dd></dl><div class="diff"><section><h3>Before</h3><pre>${escape(JSON.stringify(d.before, null, 2))}</pre></section><section><h3>After</h3><pre>${escape(JSON.stringify(d.after, null, 2))}</pre></section></div></details>`,
    )
    .join("");
  await writeFile(
    resolve(run, "review.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Atlas cleanup review</title><style>body{font:15px/1.6 system-ui,sans-serif;background:#edf1f2;color:#20313a;margin:0}main{max-width:1150px;margin:40px auto;padding:0 22px}h1{font-size:30px;margin-bottom:8px}p{color:#465b65}nav{display:flex;gap:12px;position:sticky;top:0;padding:16px 0;background:#edf1f2}input,select{font:inherit;border:1px solid #b6c7cd;border-radius:6px;padding:10px;background:#fff}input{flex:1;min-width:0}.record{background:#fafcfb;border:1px solid #d4dfe2;border-radius:8px;padding:14px 18px;margin:8px 0}.record[hidden]{display:none}summary{cursor:pointer;display:flex;justify-content:space-between;gap:10px}summary span{color:#17655f}dd{margin:0;overflow-wrap:anywhere}dt{font-weight:600;margin-top:10px}.diff{display:grid;grid-template-columns:1fr 1fr;gap:20px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}a{color:#17655f}@media(max-width:650px){.diff{grid-template-columns:1fr}nav{flex-direction:column}}</style><main><h1>Atlas account cleanup</h1><p>${applied ? "Applied cleanup" : "Cleanup preview"} · ${counts.listed} directory · ${counts.review} needs review · ${counts.archived} archived</p><p>Every source record is retained. No new bot or Sybil verdicts were assigned. Source identities and rosters checked ${escape(sourceAt)}. <a href="REPORT.md">Full report</a> · <a href="review.csv">CSV</a></p><nav><input id="search" aria-label="Search records" placeholder="Search names, IDs or review reasons"><select id="state" aria-label="Record state"><option value="review">Needs review</option><option value="archived">Archived</option><option value="listed">Directory</option><option value="all">All records</option></select></nav><p id="count"></p>${rows}</main><script>const search=document.getElementById('search'),state=document.getElementById('state'),rows=[...document.querySelectorAll('.record')];function filter(){const q=search.value.trim().toLowerCase();let n=0;for(const r of rows){r.hidden=!(state.value==='all'||r.dataset.state===state.value)||!r.dataset.search.includes(q);if(!r.hidden)n++;}document.getElementById('count').textContent=n+' records';}search.addEventListener('input',filter);state.addEventListener('change',filter);filter();</script></html>`,
    { mode: 0o600 },
  );
}
