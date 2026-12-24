import assert from "node:assert/strict";
import test from "node:test";
import { toast as sonner } from "sonner";
import { toast } from "./toast";

function durationOf(id: string | number) {
  const shown = sonner.getHistory().find((item) => item.id === id);
  return shown && "duration" in shown ? shown.duration : undefined;
}

const action = { label: "Desfazer", onClick: () => {} };

test("problems stay longer than confirmations", () => {
  assert.equal(durationOf(toast.success("Salvo")), 4000);
  assert.equal(durationOf(toast.info("Sem mudanças")), 4000);
  assert.equal(durationOf(toast.warning("Falha nos anexos")), 6000);
  assert.equal(durationOf(toast.error("Não foi possível salvar")), 6000);
});

test("a toast with an action stays the longest", () => {
  assert.equal(durationOf(toast.success("Captura descartada", { action })), 8000);
  assert.equal(durationOf(toast.success("Pagamento registrado", { action: undefined })), 4000);
});

test("an explicit duration wins", () => {
  assert.equal(durationOf(toast.success("Importado", { action, duration: 12000 })), 12000);
});
