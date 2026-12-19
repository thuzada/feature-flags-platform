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

  it("liga para todos com 100%", () => {
    const flag = { key: "f", enabled: true, rolloutPercentage: 100 };
    expect(isEnabled(flag, false, { userId: "u1" })).toBe(true);
  });

  it("desliga para todos com 0%", () => {
    const flag = { key: "f", enabled: true, rolloutPercentage: 0 };
    expect(isEnabled(flag, true, { userId: "u1" })).toBe(false);
  });

  it("flag desligada ignora o percentual", () => {
    const flag = { key: "f", enabled: false, rolloutPercentage: 100 };
    expect(isEnabled(flag, true, { userId: "u1" })).toBe(false);
  });

  it("o mesmo usuário recebe sempre a mesma resposta", () => {
    const flag = { key: "f", enabled: true, rolloutPercentage: 50 };
    const primeira = isEnabled(flag, false, { userId: "u42" });
    for (let i = 0; i < 100; i++) {
      expect(isEnabled(flag, false, { userId: "u42" })).toBe(primeira);
    }
  });

  it("distribui perto do percentual configurado", () => {
    const flag = { key: "f", enabled: true, rolloutPercentage: 30 };
    let ligados = 0;
    for (let i = 0; i < 10_000; i++) {
      if (isEnabled(flag, false, { userId: `user-${i}` })) ligados++;
    }
    expect(ligados / 10_000).toBeGreaterThan(0.27);
    expect(ligados / 10_000).toBeLessThan(0.33);
  });

  it("sem userId, o percentual desliga a flag", () => {
    for (const pct of [1, 50, 99]) {
      const flag = { key: "f", enabled: true, rolloutPercentage: pct };
      expect(isEnabled(flag, true)).toBe(false);
      expect(isEnabled(flag, true, { userId: "" })).toBe(false);
    }
  });
});