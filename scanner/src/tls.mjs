import tls from "node:tls";

function handshake(host, port, options, timeout) {
  return new Promise((resolve) => {
    let socket;
    const done = (v) => {
      clearTimeout(timer);
      socket?.destroy();
      resolve(v);
    };
    const timer = setTimeout(() => done({ error: "timed out" }), timeout);
    try {
      socket = tls.connect(
        {
          host,
          port,
          servername: host,
          // Validity is recorded and reported; it must not stop the inspection.
          rejectUnauthorized: false,
          ALPNProtocols: ["h2", "http/1.1"],
          ...options,
        },
        () =>
          done({
            protocol: socket.getProtocol(),
            alpn: socket.alpnProtocol || null,
            cipher: socket.getCipher(),
            authorized: socket.authorized,
            authorizationError: socket.authorizationError
              ? String(socket.authorizationError)
              : null,
            certificate: describe(socket.getPeerX509Certificate()),
          }),
      );
      socket.on("error", (e) => done({ error: e.code || e.message }));
    } catch (e) {
      done({ error: e.message });
    }
  });
}

function describe(cert) {
  if (!cert) return null;
  const key = cert.publicKey;
  return {
    subject: cert.subject,
    issuer: cert.issuer,
    validTo: new Date(cert.validTo).toISOString(),
    keyType: key.asymmetricKeyType,
    keyBits: key.asymmetricKeyDetails?.modulusLength ?? null,
    curve: key.asymmetricKeyDetails?.namedCurve ?? null,
    raw: cert.raw,
    spki: key.export({ type: "spki", format: "der" }),
  };
}

export async function inspectTls(url, { timeout = 10000 } = {}) {
  const { protocol, hostname, port } = new URL(url);
  if (protocol !== "https:") return null;
  // Behind an intercepting proxy the certificate and protocol are the proxy's.
  if (process.env.HTTPS_PROXY || process.env.https_proxy)
    return { error: "an HTTPS proxy is in use, so TLS cannot be inspected" };
  const p = Number(port) || 443;
  const [current, legacy, tls12] = await Promise.all([
    handshake(hostname, p, {}, timeout),
    handshake(
      hostname,
      p,
      {
        minVersion: "TLSv1",
        maxVersion: "TLSv1.1",
        ciphers: "DEFAULT@SECLEVEL=0",
      },
      timeout,
    ),
    handshake(
      hostname,
      p,
      { minVersion: "TLSv1.2", maxVersion: "TLSv1.2" },
      timeout,
    ),
  ]);
  return { ...current, legacy: legacy.protocol ?? null, tls12 };
}
