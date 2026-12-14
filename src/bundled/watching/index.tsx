import type { PluginModule } from "../../plugins/api";
import { createTab } from "./Tab";

export const inject = ["agents", "relay", "navigation"];
export const apply: PluginModule["apply"] = ({ agents, relay, navigation }) => {
  // Attention runs only while this plugin is on to show and control it.
  agents.controlAttention();
  agents.registerTab({
    id: "watching",
    title: "Attention",
    // A hosted agent's attention runs with its provider, which may offer it.
    when: (agent) =>
      agent.place === "here" ||
      (agent.place === "hosted" && !!agents.hostedAttention(agent.pubkey)),
    component: createTab({ agents, relay, navigation }),
  });
};
