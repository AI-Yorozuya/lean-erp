import { clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: { spacing: ["card"] },
    classGroups: {
      h: [{ h: ["control", "control-sm", "control-xs"] }],
      w: [{ w: ["btn"] }],
      "min-w": ["w-btn-add"],
    },
  },
});

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
