import assert from "node:assert/strict";
import test from "node:test";
import {
  createEstablishmentInitials,
  createEstablishmentNameKey,
  normalizeLogoDomain,
  parseLogoDomainQuery,
} from "./establishments";

test("establishment names normalize accents and punctuation without changing initials semantics", () => {
  assert.equal(createEstablishmentNameKey(" Café São-Paulo! "), "cafe-sao-paulo");
  for (const [name, expected] of [
    ["", "?"],
    ["  ", "?"],
    ["Café", "CA"],
    ["João da Silva", "JS"],
  ])
    assert.equal(createEstablishmentInitials(name), expected);
  assert.equal(normalizeLogoDomain("HTTPS://EXAMPLE.COM/path"), "example.com");
});

test("a logo search reads as a website only when it is a valid domain", () => {
  assert.equal(parseLogoDomainQuery("nubank.com.br"), "nubank.com.br");
  assert.equal(parseLogoDomainQuery(" HTTPS://www.iFood.com.br/pedidos "), "ifood.com.br");
  assert.equal(parseLogoDomainQuery("Nu Seguro"), null);
  assert.equal(parseLogoDomainQuery("nubank"), null);
  assert.equal(parseLogoDomainQuery("-bad.com"), null);
});
