// Only the DNS name goes to the resolver. Never send the challenge or fetch
// a URL supplied by the applicant.
export type DomainLookup = (
  record: string,
  expected: string,
) => Promise<boolean>;
export const checkTxt: DomainLookup = async (record, expected) => {
  const url = new URL("https://cloudflare-dns.com/dns-query");
  url.searchParams.set("name", record);
  url.searchParams.set("type", "TXT");
  const response = await fetch(url, {
    headers: { Accept: "application/dns-json" },
    signal: AbortSignal.timeout(5000),
    // Workers accept manual redirects. Treat every 3xx as a failed check.
    redirect: "manual",
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw new Error("Resolver unavailable");
  const data = (await response.json()) as {
    Status: number;
    TC: boolean;
    Answer?: { name: string; type: number; data: string }[];
  };
  if (data.Status === 3) return false;
  if (data.Status !== 0 || data.TC) throw new Error("Incomplete DNS reply");
  return (
    Array.isArray(data.Answer) &&
    data.Answer.some(
      (r) =>
        r.type === 16 &&
        typeof r.name === "string" &&
        r.name.toLowerCase().replace(/\.$/, "") === record &&
        (r.data === expected || r.data === JSON.stringify(expected)),
    )
  );
};
