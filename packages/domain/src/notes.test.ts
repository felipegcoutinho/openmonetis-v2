import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateChecklistProgress,
  createNoteAggregateDraft,
  NoteRuleError,
  noteContentMaximumLength,
  noteItemsMaximumCount,
  noteItemTextMaximumLength,
  noteTitleMaximumLength,
  replaceNoteAggregateDraft,
  sortNoteItemsByCompletion,
} from "./notes";

function rejectsWith(code: string) {
  return (error: unknown) => error instanceof NoteRuleError && error.code === code;
}

test("a text note keeps its trimmed content and collapses spaces in the title", () => {
  assert.deepEqual(
    createNoteAggregateDraft({
      userId: "user",
      title: "  Lista   de   compras ",
      kind: "text",
      content: "  arroz\n  feijão  ",
    }),
    {
      note: {
        userId: "user",
        title: "Lista de compras",
        kind: "text",
        content: "arroz\n  feijão",
        dueDate: null,
        isCompleted: false,
      },
      items: [],
    },
  );
});

test("a note title is required and limited in length", () => {
  for (const title of ["   ", "a".repeat(noteTitleMaximumLength + 1)]) {
    assert.throws(
      () => createNoteAggregateDraft({ userId: "user", title, kind: "text", content: "x" }),
      rejectsWith("invalid_note_title"),
    );
  }
  assert.doesNotThrow(() =>
    createNoteAggregateDraft({
      userId: "user",
      title: "a".repeat(noteTitleMaximumLength),
      kind: "text",
      content: "x",
    }),
  );
});

test("a text note requires content within the limit", () => {
  for (const content of ["  ", "a".repeat(noteContentMaximumLength + 1)]) {
    assert.throws(
      () => createNoteAggregateDraft({ userId: "user", title: "Nota", kind: "text", content }),
      rejectsWith("invalid_note_content"),
    );
  }
});

test("a task note keeps its due date and completion, with optional content", () => {
  const draft = createNoteAggregateDraft({
    userId: "user",
    title: "Pagar IPTU",
    kind: "task",
    content: "   ",
    dueDate: "2028-02-29",
    isCompleted: true,
  });

  assert.deepEqual(draft.note, {
    userId: "user",
    title: "Pagar IPTU",
    kind: "task",
    content: null,
    dueDate: "2028-02-29",
    isCompleted: true,
  });
  assert.equal(
    createNoteAggregateDraft({ userId: "u", title: "T", kind: "task", dueDate: "2026-11-28" }).note
      .isCompleted,
    false,
  );
});

test("a task note rejects impossible dates and content over the limit", () => {
  for (const dueDate of ["2027-02-29", "2026-13-01", "28/11/2026", "2026-11-28T10:00:00Z"]) {
    assert.throws(
      () => createNoteAggregateDraft({ userId: "u", title: "T", kind: "task", dueDate }),
      rejectsWith("invalid_note_due_date"),
      dueDate,
    );
  }
  assert.throws(
    () =>
      createNoteAggregateDraft({
        userId: "u",
        title: "T",
        kind: "task",
        dueDate: "2026-11-28",
        content: "a".repeat(noteContentMaximumLength + 1),
      }),
    rejectsWith("invalid_note_content"),
  );
});

test("a checklist numbers its items in order and normalizes their text", () => {
  const draft = createNoteAggregateDraft({
    userId: "user",
    title: "Mercado",
    kind: "checklist",
    items: [{ text: "  leite  integral " }, { text: "pão", isCompleted: true }],
  });

  assert.equal(draft.note.content, null);
  assert.deepEqual(draft.items, [
    { userId: "user", text: "leite integral", isCompleted: false, position: 0 },
    { userId: "user", text: "pão", isCompleted: true, position: 1 },
  ]);
});

test("a checklist rejects empty, oversized or blank item lists", () => {
  const cases = [
    [],
    Array.from({ length: noteItemsMaximumCount + 1 }, () => ({ text: "x" })),
    [{ text: "   " }],
    [{ text: "a".repeat(noteItemTextMaximumLength + 1) }],
  ];

  for (const items of cases) {
    assert.throws(
      () => createNoteAggregateDraft({ userId: "u", title: "C", kind: "checklist", items }),
      rejectsWith("invalid_note_items"),
    );
  }
});

test("only a replaced checklist may keep its existing item IDs, never duplicated", () => {
  const items = [{ id: "item-1", text: "leite" }, { text: "pão" }];

  assert.throws(
    () => createNoteAggregateDraft({ userId: "u", title: "C", kind: "checklist", items }),
    rejectsWith("invalid_note_items"),
  );
  assert.deepEqual(
    replaceNoteAggregateDraft({
      userId: "u",
      title: "C",
      kind: "checklist",
      currentKind: "checklist",
      items,
    }).items.map((item) => item.id),
    ["item-1", undefined],
  );
  assert.throws(
    () =>
      replaceNoteAggregateDraft({
        userId: "u",
        title: "C",
        kind: "checklist",
        currentKind: "checklist",
        items: [
          { id: "item-1", text: "a" },
          { id: "item-1", text: "b" },
        ],
      }),
    rejectsWith("invalid_note_items"),
  );
});

test("a replaced note cannot change its kind", () => {
  assert.throws(
    () =>
      replaceNoteAggregateDraft({
        userId: "u",
        title: "Nota",
        kind: "text",
        content: "x",
        currentKind: "checklist",
      }),
    rejectsWith("note_kind_mismatch"),
  );
});

test("checklist progress counts completed items and rounds the percentage", () => {
  assert.deepEqual(
    calculateChecklistProgress([
      { isCompleted: true },
      { isCompleted: false },
      { isCompleted: false },
    ]),
    { totalItemCount: 3, completedItemCount: 1, completionPercentage: 33 },
  );
  assert.deepEqual(calculateChecklistProgress([]), {
    totalItemCount: 0,
    completedItemCount: 0,
    completionPercentage: 0,
  });
});

test("note items list pending ones first, each group by position, without mutating the input", () => {
  const items = [
    { id: "a", isCompleted: true, position: 0 },
    { id: "b", isCompleted: false, position: 2 },
    { id: "c", isCompleted: false, position: 1 },
    { id: "d", isCompleted: true, position: 3 },
  ];

  assert.deepEqual(
    sortNoteItemsByCompletion(items).map((item) => item.id),
    ["c", "b", "a", "d"],
  );
  assert.deepEqual(
    items.map((item) => item.id),
    ["a", "b", "c", "d"],
  );
});
