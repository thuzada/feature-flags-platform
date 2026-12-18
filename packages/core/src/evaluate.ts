import type { FlagDefinition } from "./types";

function isEnabled(flag: FlagDefinition): boolean {
  return Boolean(flag.enabled);
}
