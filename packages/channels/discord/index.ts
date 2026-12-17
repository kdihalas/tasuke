import { Client, GatewayIntentBits, Partials } from "discord.js";
import type { Assistant } from "@tasuke/gateway/control.ts";
import { direct } from "@tasuke/gateway/channels.ts";
import { secret } from "@tasuke/credentials/index.ts";
export async function discord(a: Assistant) {
  const users = secret("TASUKE_DISCORD_USERS").split(",");
  const client = new Client({
    intents: [GatewayIntentBits.DirectMessages],
    partials: [Partials.Channel],
    allowedMentions: { parse: [] },
  });
  const receive = direct(a, "discord", users, async (id, body) => {
    await client.users.send(id, body);
  });
  client.on("messageCreate", (msg) => {
    if (!msg.author.bot && !msg.guildId && msg.channel.isDMBased())
      void receive(msg.author.id, msg.id, msg.content);
  });
  await client.login(secret("TASUKE_DISCORD_TOKEN"));
  return () => client.destroy();
}
