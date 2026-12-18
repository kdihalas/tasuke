export function field(value: unknown, max = 8000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid field");
  return value.trim();
}
export function identifier(value: unknown) {
  const id = field(value, 64);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("Invalid identifier");
  return id;
}
export const enabled = (key: string) => process.env[key] === "1";

export function searxngEndpoint() {
  const value = process.env.TASUKE_SEARXNG_URL;
  if (value === undefined) return;
  const url = URL.parse(value);
  if (
    !url || url.username || url.password || url.search || url.hash ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)))
  ) throw Error("Invalid SearXNG URL: use HTTPS or loopback HTTP, without credentials, query or fragment");
  return url.href;
}
