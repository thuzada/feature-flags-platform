import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt é lento e gasta memória de propósito: testar milhões de senhas
// vazadas contra esses hashes fica caro demais. Vem no Node, sem dependência nativa.
// Cerca de 180 ms por hash. Nos testes (Vitest) usamos um custo baixo, senão
// cada teste que cria uma conta ficaria lento. Os parâmetros ficam salvos junto
// com o hash, então a verificação funciona com qualquer custo.
const PARAMS = { N: process.env.VITEST ? 2 ** 10 : 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, params: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { ...params, maxmem: MAX_MEMORY }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

// Formato: scrypt$N$r$p$sal$hash. Os parâmetros vão junto para poderem
// ficar mais fortes no futuro sem invalidar as senhas antigas.
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, PARAMS);
  return [
    "scrypt",
    PARAMS.N,
    PARAMS.r,
    PARAMS.p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, n, r, p, salt, hash] = stored.split("$");
  if (algorithm !== "scrypt" || !n || !r || !p || !salt || !hash) {
    return false;
  }

  const expected = Buffer.from(hash, "base64");
  const key = await derive(password, Buffer.from(salt, "base64"), {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  // Comparação em tempo constante: não vaza quantos bytes bateram.
  return key.length === expected.length && timingSafeEqual(key, expected);
}
