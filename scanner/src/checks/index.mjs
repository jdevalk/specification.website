import accessibility from "./accessibility.mjs";
import agentReadiness from "./agent-readiness.mjs";
import foundations from "./foundations.mjs";
import i18n from "./i18n.mjs";
import performance from "./performance.mjs";
import privacy from "./privacy.mjs";
import resilience from "./resilience.mjs";
import security from "./security.mjs";
import seo from "./seo.mjs";
import wellKnown from "./well-known.mjs";

/** Topic slug → check. Slugs are unique across the specification. */
export const checks = {
  ...accessibility,
  ...agentReadiness,
  ...foundations,
  ...i18n,
  ...performance,
  ...privacy,
  ...resilience,
  ...security,
  ...seo,
  ...wellKnown,
};

/** Compare the checks with the specification, in both directions. */
export function coverage(topics) {
  const known = new Set(topics.map((t) => t.slug));
  const by = (auto) => topics.filter((t) => checks[t.slug]?.auto === auto);
  return {
    full: by("full"),
    partial: by("partial"),
    manual: by("manual"),
    undecided: topics.filter((t) => !checks[t.slug]),
    stale: Object.keys(checks).filter((slug) => !known.has(slug)),
  };
}
