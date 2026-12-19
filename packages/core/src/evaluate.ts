import { hashToBucket } from "./hash";
import type { EvaluationContext, FlagDefinition } from "./types";

export function isEnabled(
  flag: FlagDefinition | undefined,
  defaultValue: boolean,
  context?: EvaluationContext,
): boolean {
  if (flag === undefined) {
    return defaultValue;
  }
  if (flag.enabled === false) {
    return false;
  }

  if (flag.rolloutPercentage === undefined) {
    return true;
  }

  if (!context?.userId) {
    return false;
  }

  const bucket = hashToBucket(`${flag.key}:${context.userId}`);
  return bucket < flag.rolloutPercentage;
}
