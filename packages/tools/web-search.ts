import { field } from "@tasuke/config/index.ts";

export async function searchWeb(endpoint: string, query: string, signal?: AbortSignal) {
  const url = new URL(endpoint);
  url.searchParams.set("q", field(query, 500));
  url.searchParams.set("format", "json");
  const deadline = AbortSignal.timeout(10_000);
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  }).catch(() => { throw Error("Could not reach SearXNG or the search timed out"); });
  if (!response.ok || !response.body)
    throw Error(`SearXNG returned HTTP ${response.status}. Check that JSON output is enabled.`);

  let data: { results?: unknown } | null;
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 1024 * 1024) throw Error("Response too large");
      chunks.push(chunk);
    }
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Error("Could not read a SearXNG JSON response within the size and time limits");
  }
  if (!Array.isArray(data?.results)) throw Error("SearXNG response has no results array");
  const results = [];
  for (const hit of data.results) {
    if (typeof hit?.url !== "string" || hit.url.length > 2048 || typeof hit.title !== "string") continue;
    const target = URL.parse(hit.url);
    if (
      !target || target.href.length > 2048 ||
      !["http:", "https:"].includes(target.protocol) || target.username || target.password
    ) continue;
    results.push({
      title: hit.title.slice(0, 150),
      url: target.href,
      snippet: typeof hit.content === "string" ? hit.content.slice(0, 450) : "",
    });
    if (results.length === 5) break;
  }
  return results;
}
