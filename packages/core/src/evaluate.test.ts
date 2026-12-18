import { describe, it, expect } from "vitest";
import { isEnabled } from "./evaluate";

describe("isEnabled", () => {
  it("retorna true quando a flag está ligada", () => {
    const flag = { key: "novo-pagamento", enabled: true };
    expect(isEnabled(flag, false)).toBe(true);
  });

  it("retorna false quando a flag está desligada", () => {
    const flag = { key: "novo-pagamento", enabled: false };
    expect(isEnabled(flag, true)).toBe(false);
  });

  it("retorna o valor padrão quando a flag não existe", () => {
    expect(isEnabled(undefined, true)).toBe(true);
    expect(isEnabled(undefined, false)).toBe(false);
  });
});