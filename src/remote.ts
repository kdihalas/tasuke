// Consume Tasuke's single-line JSON SSE frames. Each update replaces the previous snapshot.
export async function remoteAsk(
  base: string,
  token: string | undefined,
  content: string,
  requestId: string,
  write: (text: string) => void,
) {
  if (!token) throw new Error("Set TASUKE_TOKEN for remote access");
  const url = new URL("/v1/ask", base);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    )
  )
    throw new Error("Use HTTPS or a loopback SSH tunnel");
  const res = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ content, requestId }),
  });
  if (!res.ok || !res.body) throw new Error("Tasuke HTTP " + res.status);
  let buffer = "",
    shown = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (frame.startsWith(":")) continue;
      const [kind, data] = frame.split("\n");
      const text: string = JSON.parse(data.slice(6));
      if (kind === "event: error") throw new Error(text);
      if (kind === "event: request") continue;
      if (kind !== "event: partial" && kind !== "event: done")
        throw new Error("Unexpected stream event");
      if (text !== shown)
        write(text.startsWith(shown) ? text.slice(shown.length) : "\n" + text);
      shown = text;
      if (kind === "event: done") return;
    }
  }
  throw new Error("Stream interrupted. Retry with the same TASUKE_REQUEST_ID.");
}
