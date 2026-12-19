// Gera uma chave a partir de um nome: "Novo Checkout é Top!" -> "novo-checkout-e-top".
// Segue a regra da API: letras minúsculas, números e hífen.
export function slugify(text: string, maxLength: number): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/, "");
}
