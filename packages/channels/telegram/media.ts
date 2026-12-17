import { attachmentReader } from "@tasuke/gateway/media.ts";
export type { Media, Input } from "@tasuke/gateway/media.ts";
type Call = (
  method: string,
  body: object,
  signal: AbortSignal,
) => Promise<unknown>;

export function mediaReader(token: string, call: Call, http = fetch) {
  return attachmentReader(async (file, signal) => {
    const info = (await call("getFile", { file_id: file.file_id }, signal)) as {
      file_path: string;
    };
    if (!/^[\w-]+\/[\w-]+\.\w+$/.test(info.file_path))
      throw Error("Invalid path");
    return "https://api.telegram.org/file/bot" + token + "/" + info.file_path;
  }, http);
}
