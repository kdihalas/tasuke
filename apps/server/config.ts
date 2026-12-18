import { loadConfig, initConfig } from "@tasuke/config/file.ts";
import { searxngEndpoint } from "@tasuke/config/index.ts";
import { chatModel } from "@tasuke/runtime/local.ts";
import { mcpServers } from "@tasuke/mcp/index.ts";
import { telegramConfig } from "@tasuke/telegram/telegram.ts";
import { discordConfig } from "@tasuke/discord/index.ts";

export function serverConfig() {
  const file = loadConfig();
  const env = process.env;
  const token = env.TASUKE_TOKEN;
  if (!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token))
    throw Error(
      "Set server.token or TASUKE_TOKEN to a random 32–128 character base64url token",
    );
  chatModel();
  if (!env.TYPESAFE_API_KEY?.trim())
    throw Error("Missing jev.apiKey or TYPESAFE_API_KEY");
  const port = Number(env.TASUKE_PORT ?? 4381);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid server port");
  const telegram = telegramConfig(env);
  if (env.TASUKE_DISCORD_TOKEN) discordConfig(env);
  if (
    env.TASUKE_SLACK_TOKEN &&
    (!env.TASUKE_SLACK_TEAM ||
      !env.TASUKE_SLACK_APP_TOKEN ||
      !env.TASUKE_SLACK_USERS)
  )
    throw Error("Incomplete Slack configuration");
  mcpServers(env);
  searxngEndpoint();
  return { file, token, port, telegram };
}

if (import.meta.main) {
  try {
    if (process.argv[2] === "init") console.log("Created " + initConfig());
    else if (process.argv[2] === "check") {
      const { file } = serverConfig();
      console.log(
        "Validated Tasuke server settings from " +
          (file ?? "environment variables"),
      );
    } else throw Error("Use init or check");
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Configuration failed",
    );
    process.exitCode = 1;
  }
}
