// Small parsers for the formats the checks share.

/** Split on a separator, ignoring any inside <…> or "…". */
function splitOutside(input, separator) {
  const out = [];
  let quoted = false;
  let angled = false;
  let current = "";
  for (const c of input) {
    if (c === '"' && !angled) quoted = !quoted;
    else if (c === "<" && !quoted) angled = true;
    else if (c === ">" && !quoted) angled = false;
    if (c === separator && !quoted && !angled) {
      out.push(current);
      current = "";
    } else current += c;
  }
  out.push(current);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** RFC 8288 Link header → [{ href, rel: [...], params }] */
export function parseLinkHeader(value = "") {
  return splitOutside(value, ",").flatMap((part) => {
    const [target, ...rest] = splitOutside(part, ";");
    const href = target?.match(/^<(.*)>$/)?.[1];
    if (href === undefined) return [];
    const params = {};
    for (const p of rest) {
      const eq = p.indexOf("=");
      const name = (eq < 0 ? p : p.slice(0, eq)).trim().toLowerCase();
      params[name] ??=
        eq < 0
          ? ""
          : p
              .slice(eq + 1)
              .trim()
              .replace(/^"|"$/g, "");
    }
    return [
      {
        href,
        rel: (params.rel ?? "").toLowerCase().split(/\s+/).filter(Boolean),
        params,
      },
    ];
  });
}

/** CSP header (possibly several policies joined by commas) → array of directive maps. */
export function parseCsp(value = "") {
  return value
    .split(",")
    .map((policy) => {
      const directives = {};
      for (const d of policy.split(";")) {
        const [name, ...sources] = d.trim().split(/\s+/);
        if (name) directives[name.toLowerCase()] ??= sources;
      }
      return directives;
    })
    .filter((d) => Object.keys(d).length);
}

export function parseCookie(line) {
  const [pair, ...attrs] = line.split(";").map((s) => s.trim());
  const eq = pair.indexOf("=");
  const cookie = { name: eq < 0 ? pair : pair.slice(0, eq), attributes: {} };
  for (const a of attrs) {
    const i = a.indexOf("=");
    cookie.attributes[(i < 0 ? a : a.slice(0, i)).trim().toLowerCase()] =
      i < 0 ? true : a.slice(i + 1).trim();
  }
  return cookie;
}

export function parseCacheControl(value = "") {
  const out = {};
  for (const part of splitOutside(value, ",")) {
    const [k, v] = part.split("=");
    out[k.trim().toLowerCase()] =
      v === undefined ? true : v.trim().replace(/"/g, "");
  }
  return out;
}

/** RFC 9309 robots.txt, plus the Content-Signal and Agentmap extensions. */
export function parseRobots(text = "") {
  const groups = [];
  const sitemaps = [];
  const agentmaps = [];
  const orphans = [];
  let group = null;
  let collecting = false;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/)) {
    const m = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2];
    if (key === "sitemap") sitemaps.push(value);
    else if (key === "agentmap") agentmaps.push(value);
    else if (key === "user-agent") {
      if (!collecting) {
        group = { agents: [], rules: [], signals: [] };
        groups.push(group);
        collecting = true;
      }
      group.agents.push(value.toLowerCase());
    } else {
      if (!group) {
        orphans.push(line.trim());
        continue;
      }
      collecting = false;
      if (key === "allow" || key === "disallow")
        group.rules.push({ allow: key === "allow", path: value });
      else if (key.startsWith("content-signal"))
        group.signals.push({ key, value });
    }
  }
  return { groups, sitemaps, agentmaps, orphans };
}

export function robotsAllows(robots, agent, path) {
  const name = agent.toLowerCase();
  const named = robots.groups.filter((g) => g.agents.includes(name));
  const rules = (
    named.length ? named : robots.groups.filter((g) => g.agents.includes("*"))
  ).flatMap((g) => g.rules);
  let best = null;
  for (const rule of rules) {
    if (!rule.path || !matchesRule(rule.path, path)) continue;
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow)
    )
      best = rule;
  }
  return best ? best.allow : true;
}

// Linear wildcard matching: robots.txt is untrusted, so no regex is built from it.
function matchesRule(pattern, path) {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    if (anchored && i === parts.length - 1)
      return path.length - parts[i].length >= at && path.endsWith(parts[i]);
    const found = path.indexOf(parts[i], at);
    if (found < 0) return false;
    at = found + parts[i].length;
  }
  return !anchored || at === path.length;
}

/** Validity of a BCP 47 tag, including the region-only and unknown-code mistakes. */
export function languageTagProblem(tag) {
  if (!tag?.trim()) return "is empty";
  if (/_/.test(tag)) return `"${tag}" uses an underscore; use a hyphen`;
  try {
    const locale = new Intl.Locale(tag);
    const names = new Intl.DisplayNames(["en"], {
      type: "language",
      fallback: "none",
    });
    if (!names.of(locale.language))
      return `"${tag}" is not a known language code`;
  } catch {
    return `"${tag}" is not a valid BCP 47 tag`;
  }
  return null;
}
