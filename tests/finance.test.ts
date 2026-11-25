import test from "node:test";
import assert from "node:assert/strict";
import { resolveAssociationRoute } from "../lib/association-route.ts";
import {
  businessToday,
  downloadName,
  initialRange,
  integerVnd,
  openDateRange,
  rangeError,
  requestFor,
  transactionActions,
  vnd,
} from "../lib/finance.ts";

test("finance proxy routes match the backend contract and reject unknown operations", () => {
  const routes = {
    GET: [
      "settings",
      "summary",
      "daily",
      "daily/2026-11-25",
      "transactions/entry/audit",
      "transactions/entry/attachments/file",
      "pending-receipts",
      "export",
    ],
    POST: [
      "settings/opening",
      "daily/2026-11-25/close",
      "transactions/preview",
      "transactions",
      "transactions/entry/void",
      "transactions/entry/reverse",
      "sponsorships/source/receive",
    ],
    PATCH: ["transactions/entry"],
  };
  for (const [method, paths] of Object.entries(routes)) {
    for (const path of paths) {
      const parts = ("finance/" + path).split("/");
      assert.deepEqual(resolveAssociationRoute(method, parts), {
        path: "/admin/finance/" + path,
      });
      assert.equal(resolveAssociationRoute("DELETE", parts).status, 405);
    }
  }
  for (const path of [
    "daily/not-a-date",
    "transactions/entry/attachments",
    "settings/unknown",
    "sponsorships/../receive",
    "transactions/entry/audit/more",
  ]) {
    assert.equal(
      resolveAssociationRoute("GET", ("finance/" + path).split("/")).status,
      404,
    );
  }
});

test("finance dates and VND respect Vietnam boundaries and integer constraints", () => {
  const today = businessToday(new Date("2026-11-30T17:04:00.000Z"));
  assert.equal(today, "2026-12-01");
  assert.deepEqual(initialRange(today), {
    from: "2026-12-01",
    to: "2026-12-01",
  });
  assert.equal(
    rangeError({ from: "2026-11-01", to: "2026-12-01" }, "2026-11-25", today),
    "",
  );
  assert.match(
    rangeError({ from: "2026-11-31", to: today }, "2026-11-01", today),
    /đầy đủ/,
  );
  assert.match(
    rangeError({ from: "2025-01-01", to: today }, "2025-01-01", today, 366),
    /366/,
  );
  assert.match(
    rangeError({ from: "2026-11-01", to: "2026-11-21" }, "2026-11-25", today),
    /ngày mở sổ/,
  );
  assert.deepEqual(openDateRange("2026-11-25", today, today), {
    min: "2026-12-02",
    max: today,
    available: false,
  });
  assert.equal(vnd(21500000).replace(/\s/g, " "), "21.500.000 ₫");
  assert.equal(integerVnd("0", 0, 10), 0);
  assert.equal(integerVnd("1.5", 1, 10), null);
  assert.equal(integerVnd("1e5", 1, 100000), null);
});

test("closed, source, refunded and voided entries expose only valid actions", () => {
  const manual = { sourceType: "MANUAL", status: "POSTED" } as const;
  const source = { ...manual, sourceType: "MEMBERSHIP_FEE" } as const;
  assert.deepEqual(transactionActions(manual, "OPEN", false, true), {
    editable: true,
    reversible: true,
  });
  assert.deepEqual(transactionActions(manual, "CLOSED", false, true), {
    editable: false,
    reversible: true,
  });
  assert.deepEqual(transactionActions(source, "OPEN", false, true), {
    editable: false,
    reversible: false,
  });
  assert.deepEqual(transactionActions(source, "CLOSED", true, true), {
    editable: false,
    reversible: true,
  });
  assert.equal(
    transactionActions(source, "CLOSED", true, false).reversible,
    false,
  );
  for (const entry of [
    { ...manual, reversalOf: "old" },
    { ...manual, reversal: { id: "new" } },
    { ...manual, status: "VOIDED" as const },
  ]) {
    assert.deepEqual(transactionActions(entry, "OPEN", true, true), {
      editable: false,
      reversible: false,
    });
  }
});

test("finance retries retain the key for the same request and downloads preserve safe filenames", () => {
  let serial = 0;
  const createKey = () => String(++serial);
  const first = requestFor(null, { amount: 1000 }, createKey);
  assert.equal(requestFor(first, { amount: 1000 }, createKey).key, first.key);
  assert.equal(requestFor(first, { amount: 1500 }, createKey).key, "2");
  assert.equal(
    downloadName(
      "attachment; filename*=UTF-8''ch%E1%BB%A9ng%20t%E1%BB%AB.pdf",
      "fallback",
    ),
    "chứng từ.pdf",
  );
  assert.equal(
    downloadName('attachment; filename="thu-chi.xlsx"', "fallback"),
    "thu-chi.xlsx",
  );
  assert.equal(
    downloadName("attachment; filename*=UTF-8''..%2Ffile.pdf", "fallback"),
    ".._file.pdf",
  );
  assert.equal(downloadName(undefined, "fallback"), "fallback");
});
