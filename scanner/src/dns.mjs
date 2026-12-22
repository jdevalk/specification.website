// DNS over HTTPS. The system resolver cannot report whether an answer was
// DNSSEC-validated, and Node has no API for SVCB, HTTPS or DS records.
// Every method returns null when no resolver answered, so callers can tell
// "no such record" from "could not look".
const ENDPOINTS = [
  "https://cloudflare-dns.com/dns-query",
  "https://dns.google/resolve",
];

const TYPES = {
  A: 1,
  NS: 2,
  SOA: 6,
  MX: 15,
  TXT: 16,
  AAAA: 28,
  DS: 43,
  TLSA: 52,
  SVCB: 64,
  HTTPS: 65,
  CAA: 257,
};

export function createDns(http) {
  async function query(name, type) {
    for (const endpoint of ENDPOINTS) {
      const res = await http.get(
        `${endpoint}?name=${encodeURIComponent(name)}&type=${TYPES[type]}`,
        { headers: { accept: "application/dns-json" } },
      );
      if (res.status !== 200) continue;
      try {
        const json = JSON.parse(res.text);
        // 0 = NOERROR, 3 = NXDOMAIN. SERVFAIL and friends say nothing either way.
        if (json.Status !== 0 && json.Status !== 3) continue;
        return {
          secure: json.AD === true,
          records: (json.Answer ?? [])
            .filter((a) => a.type === TYPES[type])
            .map((a) => String(a.data)),
        };
      } catch {
        continue;
      }
    }
    return null;
  }

  /** The closest enclosing zone, found by walking up to the first SOA. */
  async function zone(host) {
    const labels = host.split(".");
    for (let i = 0; i < labels.length - 1; i++) {
      const name = labels.slice(i).join(".");
      const soa = await query(name, "SOA");
      if (soa === null) return null;
      if (soa.records.length) return name;
    }
    return null;
  }

  /** CAA climbs the tree: the first name with a record set wins (RFC 8659). */
  async function caa(host) {
    const labels = host.split(".");
    for (let i = 0; i < labels.length - 1; i++) {
      const name = labels.slice(i).join(".");
      const res = await query(name, "CAA");
      if (res === null) return null;
      if (res.records.length)
        return { name, records: res.records.map(decodeCaa) };
    }
    return { name: null, records: [] };
  }

  return { query, zone, caa };
}

/** Resolvers return CAA as `0 issue "ca"` or as RFC 3597 hex (`\# 22 00 05 …`). */
export function decodeCaa(data) {
  const hex = data.match(/^\\#\s+\d+\s+([\da-f\s]+)$/i)?.[1];
  if (!hex) return data;
  const b = Buffer.from(hex.replace(/\s/g, ""), "hex");
  const end = 2 + b[1];
  return `${b[0]} ${b.subarray(2, end)} "${b.subarray(end)}"`;
}
