import { showMinimap } from "@replit/codemirror-minimap";

export const minimap = showMinimap.compute(["doc"], () => ({
  create: () => ({ dom: document.createElement("div") }),
  displayText: "characters",
  showOverlay: "always",
}));
