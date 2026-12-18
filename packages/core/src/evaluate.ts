import type { FlagDefinition } from "./types";

export function isEnabled(flag: FlagDefinition | undefined , defaultValue: boolean): boolean {
    if (flag == undefined) {
        return defaultValue;
    }
    return Boolean(flag.enabled);
  }
  
