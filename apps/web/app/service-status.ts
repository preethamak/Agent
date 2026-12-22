// Caller supplies the issuer from validated deployment configuration, never a request parameter.
export async function checkIssuer(issuer: string | undefined, request = fetch) {
  if (!issuer) return null;
  const options: RequestInit = {
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  };
  async function read(path: string) {
    const response = await request(issuer + path, options);
    if (response.status !== 200) return null;
    return response.json();
  }
  const [http, discovery, keys] = await Promise.all([
    request(issuer + "/healthz", options)
      .then((r) => r.status === 204)
      .catch(() => false),
    read("/.well-known/openid-configuration")
      .then(
        (doc) =>
          doc?.issuer === issuer &&
          doc.authorization_endpoint === issuer + "/auth" &&
          doc.token_endpoint === issuer + "/token" &&
          doc.jwks_uri === issuer + "/jwks",
      )
      .catch(() => false),
    read("/jwks")
      .then(
        (doc) =>
          Array.isArray(doc?.keys) &&
          doc.keys.some(
            (key: { kty?: string; kid?: string }) => key?.kty && key.kid,
          ),
      )
      .catch(() => false),
  ]);
  return { http, discovery, keys, checkedAt: new Date().toISOString() };
}

// At most one outstanding check per warm process. A failed check also expires.
export function statusReader(request = fetch, now = Date.now) {
  let cached:
    | { issuer: string; expires: number; value: ReturnType<typeof checkIssuer> }
    | undefined;
  return (issuer: string | undefined) => {
    if (!issuer) return Promise.resolve(null);
    if (!cached || issuer !== cached.issuer || now() >= cached.expires) {
      cached = {
        issuer,
        expires: now() + 60000,
        value: checkIssuer(issuer, request),
      };
    }
    return cached.value;
  };
}
