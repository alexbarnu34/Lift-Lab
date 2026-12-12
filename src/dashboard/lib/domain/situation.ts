import type { Situation } from "@/lib/contracts";

export const SITUATION_TEXT: Record<Situation, { label: string; description: string }> = {
  boost: { label: "Boost", description: "The campaign works but is small: put more money into it." },
  stop_change: { label: "Stop or change", description: "No clear effect: stop, or change the approach." },
  scale: { label: "Scale", description: "A clear effect at good value: repeat it at a larger size." },
  cut: { label: "Cut early", description: "The effect is too weak for the spend: cut the budget early." },
};
