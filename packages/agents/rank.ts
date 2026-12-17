const stop = new Set(
  "a about after all an and are as at be before by can could do does for from give have help how i in into is it its just like make me my of on or our please should show so some that the their this to use using want was we what when where which will with would you your".split(
    " ",
  ),
);
export function terms(text: string) {
  return [
    ...new Set(
      (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (t) => t.length > 1 && !stop.has(t),
      ),
    ),
  ].slice(0, 64);
}
// Domain shorthand and distinctive symptoms seldom appear in a skill's short description.
const cues: Record<string, RegExp> = {
  "kubernetes-debug":
    /\b(crashloopbackoff|imagepullbackoff|oomkilled|kubectl|k8s|kubernetes|pods?)\b/i,
  "gitops-reconciliation":
    /\b(fluxcd|helmrelease|gitops|kustomization|argocd)\b/i,
  "slo-burn": /\b(error budget|burn rate|slo)\b/i,
  "ci-triage":
    /\b(ci|github actions|pipeline)\b.*\b(red|fail\w*|broke\w*)\b|\bfailing ci\b/i,
  review:
    /\breview (?:this |the |my |a )?(?:code|diff|pr|pull request|patch)\b/i,
  "inbox-triage": /\b(inbox|unread (?:mail|emails?))\b/i,
  "query-performance": /\b(slow quer\w+|explain analyze|query plan)\b/i,
  "incident-triage": /\b(outage|sev[ -]?[01]|production is down)\b/i,
  "calendar-coordination":
    /\b(meeting slots?|free time|mutual availability)\b/i,
};
type Skill = { name: unknown; description: unknown };
export function rankSkills(rows: Skill[], input: string) {
  const text = input.slice(0, 4000).toLowerCase();
  const query = new Set(terms(text));
  const hits = rows.map((row) => {
    const name = String(row.name),
      description = String(row.description);
    const title = terms(name);
    const explicit =
      name.includes("-") && text.split(/[^a-z0-9-]+/).includes(name);
    const matched = title.filter((w) => query.has(w)).length;
    const words = terms(description).filter((w) => query.has(w)).length;
    const score =
      (explicit ? 40 : 0) +
      (Object.hasOwn(cues, name) && cues[name].test(text) ? 12 : 0) +
      matched * 3 +
      Math.min(words, 5) +
      (title.length > 1 && matched === title.length ? 6 : 0);
    return { name, description: description.slice(0, 150), score };
  });
  return hits
    .filter((h) => h.score >= 3)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, 4);
}
