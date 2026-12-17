import bolt from "@slack/bolt";
import type { Assistant } from "@tasuke/gateway/control.ts";
import { direct } from "@tasuke/gateway/channels.ts";
import { secret } from "@tasuke/credentials/index.ts";
export async function slack(a: Assistant) {
  const team = secret("TASUKE_SLACK_TEAM");
  const users = secret("TASUKE_SLACK_USERS").split(",");
  const app = new bolt.App({
    token: secret("TASUKE_SLACK_TOKEN"),
    socketMode: true,
    appToken: secret("TASUKE_SLACK_APP_TOKEN"),
  });
  const receive = direct(a, "slack:" + team, users, async (id, text) => {
    await app.client.chat.postMessage({
      channel: id,
      text,
      mrkdwn: false,
      unfurl_links: false,
      unfurl_media: false,
    });
  });
  app.message(async ({ message, body }) => {
    if (
      body.team_id === team &&
      message.channel_type === "im" &&
      !message.subtype &&
      "user" in message &&
      message.user &&
      !("bot_id" in message) &&
      "text" in message &&
      message.text
    )
      await receive(message.user, message.ts, message.text);
  });
  await app.start();
  return () => app.stop();
}
