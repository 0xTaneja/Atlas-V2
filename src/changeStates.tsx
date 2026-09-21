import {
  Moon,
  Minus,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ReactNode } from "react";
import type { PersonActivity } from "../shared/analytics";

export type ChangeState = PersonActivity["change"];

/** State colours come from `data-state` tokens in refinement.css. Every state also has
 * an icon and a label, so meaning never depends on colour alone. */
export const stateIcon = (state: ChangeState, size = 13): ReactNode => {
  switch (state) {
    case "increased":
      return <TrendingUp size={size} />;
    case "decreased":
      return <TrendingDown size={size} />;
    case "first-observed":
      return <Sparkles size={size} />;
    case "returned":
      return <RotateCcw size={size} />;
    case "quieter":
      return <Moon size={size} />;
    default:
      return <Minus size={size} />;
  }
};

/** Chart order: growth first, quiet last. */
export const movingStates: ChangeState[] = [
  "increased",
  "first-observed",
  "returned",
  "decreased",
  "quieter",
];
