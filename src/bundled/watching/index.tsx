import type { PluginModule } from "../../plugins/api";
import { createTab } from "./Tab";
import { createHostedAttention } from "./hosted";

export const inject = ["agents", "relay", "navigation"];
export const apply: PluginModule["apply"] = ({ agents, relay, navigation }) => {
  // Attention runs only while this plugin is on to show and control it.
  agents.controlAttention();
  const hosted = createHostedAttention(agents);
  agents.registerTab({
    id: "watching",
    title: "Attention",
    // A hosted agent's attention runs with its provider, which may show it.
    when: (agent) =>
      agent.place === "here" ||
      (agent.place === "hosted" && hosted.shown(agent.pubkey)),
    subscribe: hosted.subscribe,
    component: createTab({ agents, relay, navigation, hosted }),
  });
};
