import { openAssistant as open } from "../packages/runtime/runtime.ts";
// Exercise the real Jev client and routing gate without sending test data externally.
export function openAssistant(
  ...[path, provider, model]: Parameters<typeof open>
) {
  return open(path, provider, model, {
    apiKey: "offline",
    http: async (_url, init) => {
      const { state } = JSON.parse(String(init?.body));
      return Response.json({
        model: "jev-latest",
        answers: {
          skill: {
            type: "choice",
            choice: state.request.includes("CrashLoopBackOff")
              ? "kubernetes-debug"
              : "none",
            confidence: 1,
          },
          specialist: { type: "choice", choice: "none", confidence: 1 },
          complexity: { type: "score", score: 0 },
          memory: { type: "noul", noul: 1 },
        },
      });
    },
  });
}
