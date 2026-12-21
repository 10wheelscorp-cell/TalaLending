import test from "node:test";
import assert from "node:assert/strict";
import {
  allocate,
  cash,
  centavos,
  execute,
  installmentDetails,
  loanDetails,
  schedule,
  summary,
  sum,
} from "../lib/finance";
import { addDays, manilaToday, rangeFor } from "../lib/dates";
import { Command, State, emptyState } from "../lib/model";
import { demoState } from "../lib/demo";
import { reportBlob } from "../lib/export";
const today = "2026-12-21";
const release = "2026-12-14";
const all = rangeFor("All Time", today);
function setup(weeks = 4, principal = 1000000, date = release) {
  let s = emptyState();
  s = execute(
    s,
    {
      type: "capital",
      data: {
        type: "Initial Capital",
        date: "2026-11-01",
        amount: 10000000,
        notes: "",
      },
    },
    today,
  );
  s = execute(
    s,
    {
      type: "borrower",
      data: {
        first_name: "Fictional",
        middle_name: "",
        last_name: "Borrower",
        nickname: "",
        mobile: "09XX",
        email: "",
        address: "",
        method: "Cash",
        notes: "",
      },
    },
    today,
  );
  s = execute(
    s,
    {
      type: "loan",
      data: {
        borrower_id: s.borrowers[0].id,
        principal,
        rate_bps: 500,
        weeks,
        release_date: date,
        method: "Cash",
        reference: "",
        notes: "",
      },
      confirm_existing: false,
    },
    today,
  );
  return s;
}
const payment = (
  s: State,
  amount: number,
  date = today,
  key = crypto.randomUUID(),
): Command => ({
  type: "payment",
  data: {
    loan_id: s.loans[0].id,
    amount,
    date,
    method: "Cash",
    reference: "",
    notes: "",
  },
  request_id: key,
});
const pay = (s: State, amount: number, date = today) =>
  execute(s, payment(s, amount, date), today);
test("four-week calculation", () => {
  const rows = schedule(1000000, 500, 4, release);
  assert.equal(rows[0].principal, 250000);
  assert.equal(rows[0].interest, 50000);
  assert.equal(
    sum(rows, (r) => r.principal + r.interest),
    1200000,
  );
  assert.equal(rows[0].due_date, today);
});
test("six-week calculation reconciles final installment", () => {
  const r = schedule(1000000, 500, 6, release);
  assert.equal(r[0].principal + r[0].interest, 216667);
  assert.equal(r[5].principal + r[5].interest, 216665);
  assert.equal(
    sum(r, (s) => s.interest + s.principal),
    1300000,
  );
});
test("different principal and duration", () => {
  const r = schedule(500000, 500, 2, release);
  assert.equal(r[0].principal + r[0].interest, 275000);
  assert.equal(
    sum(r, (s) => s.principal + s.interest),
    550000,
  );
});
test("rounding and centavo safety", () => {
  assert.equal(centavos("10000.01"), 1000001);
  assert.throws(() => centavos("0.001"));
  for (const p of [1, 3, 111, 100001, 999999])
    for (const w of [1, 3, 6, 52]) {
      const r = schedule(p, 500, w, release);
      assert.equal(
        sum(r, (x) => x.principal),
        p,
      );
      assert.equal(
        sum(r, (x) => x.interest),
        Math.floor((p * 500 * w + 5000) / 10000),
      );
      assert.ok(r.every((x) => x.principal >= 0 && x.interest >= 0));
    }
});
test("partial and multiple payments for one installment", () => {
  let s = pay(setup(), 25000);
  assert.equal(installmentDetails(s, today)[0].progress, "Partially Paid");
  s = pay(s, 75000);
  assert.equal(installmentDetails(s, today)[0].paid, 100000);
  assert.equal(
    sum(s.allocations, (a) => a.interest),
    50000,
  );
  assert.equal(
    sum(s.allocations, (a) => a.principal),
    50000,
  );
});
test("advance payments preserve contracted interest and oldest-first allocation", () => {
  const s = pay(setup(), 350000, release);
  assert.equal(installmentDetails(s, today)[0].remaining, 0);
  assert.equal(installmentDetails(s, today)[1].paid, 50000);
  assert.equal(
    sum(s.allocations, (a) => a.principal),
    250000,
  );
  assert.equal(
    sum(s.allocations, (a) => a.interest),
    100000,
  );
});
test("full settlement and overpayment prevention", () => {
  const s = pay(setup(), 1200000);
  assert.equal(loanDetails(s, today)[0].status, "Fully Paid");
  assert.throws(() => pay(s, 1));
});
test("overdue calculated per installment; partial remains overdue", () => {
  const s = pay(setup(4, 1000000, "2026-12-13"), 10000);
  const r = installmentDetails(s, today);
  assert.equal(r[0].daysOverdue, 1);
  assert.equal(r[0].timing, "Overdue");
  assert.equal(r[0].progress, "Partially Paid");
  assert.equal(r[1].daysOverdue, 0);
  assert.equal(loanDetails(s, today)[0].status, "Overdue");
});
test("no late fees and no advance interest deduction", () => {
  const s = setup();
  assert.equal(cash(s), 9000000);
  assert.equal(loanDetails(s, "2027-10-01")[0].outstanding, 1200000);
});
test("old principal before later interest", () => {
  const s = pay(setup(), 60000);
  assert.equal(
    sum(s.allocations, (a) => a.interest),
    50000,
  );
  assert.equal(
    sum(s.allocations, (a) => a.principal),
    10000,
  );
  assert.equal(s.allocations.length, 1);
});
test("payment reversal recomputes subsequent allocations", () => {
  let s = pay(pay(setup(), 300000), 60000);
  s = execute(
    s,
    {
      type: "reverse",
      entity: "payment",
      id: s.payments[0].id,
      reason: "Incorrect amount",
    },
    today,
  );
  assert.equal(loanDetails(s, today)[0].paid, 60000);
  assert.equal(
    sum(s.allocations, (a) => a.interest),
    50000,
  );
  assert.equal(
    sum(s.allocations, (a) => a.principal),
    10000,
  );
  assert.equal(cash(s), 9060000);
});
test("backdated payments are chronologically reallocated", () => {
  let s = pay(setup(), 60000, today);
  s = pay(s, 300000, release);
  const first = s.payments[0];
  assert.equal(
    sum(
      s.allocations.filter((a) => a.payment_id === first.id),
      (a) => a.interest,
    ),
    50000,
  );
  assert.equal(
    sum(
      s.allocations.filter((a) => a.payment_id === first.id),
      (a) => a.principal,
    ),
    10000,
  );
  assert.equal(loanDetails(s, today)[0].paid, 360000);
});
test("mandatory capital, interest, expense and report reconciliation", () => {
  let s = setup();
  let a = summary(s, all, today);
  assert.deepEqual(
    [
      a.cash,
      a.outstandingPrincipal,
      a.remainingInterest,
      a.receivables,
      a.interest,
    ],
    [9000000, 1000000, 200000, 1200000, 0],
  );
  s = pay(s, 300000);
  a = summary(s, all, today);
  assert.deepEqual(
    [
      a.cash,
      a.principal,
      a.interest,
      a.outstandingPrincipal,
      a.remainingInterest,
      a.receivables,
    ],
    [9300000, 250000, 50000, 750000, 150000, 900000],
  );
  s = execute(
    s,
    {
      type: "expense",
      data: {
        date: today,
        category: "Other",
        description: "Fee",
        amount: 10000,
        method: "Cash",
        notes: "",
      },
    },
    today,
  );
  a = summary(s, all, today);
  assert.equal(a.cash, 9290000);
  assert.equal(a.result, 40000);
  s = pay(s, 900000);
  a = summary(s, all, today);
  assert.deepEqual(
    [a.cash, a.outstandingPrincipal, a.receivables, a.interest, a.result],
    [10190000, 0, 0, 200000, 190000],
  );
  assert.equal(a.collections, a.principal + a.interest);
});
test("duplicate payment idempotency", () => {
  const s = setup();
  const command = payment(s, 300000);
  const result = execute(s, command, today);
  const retry = execute(result, command, today);
  assert.equal(retry.payments.length, 1);
  assert.equal(cash(retry), 9300000);
});
test("insufficient available capital", () => {
  const s = setup();
  assert.throws(
    () =>
      execute(
        s,
        {
          type: "loan",
          data: {
            borrower_id: s.borrowers[0].id,
            principal: 10000000,
            rate_bps: 500,
            weeks: 4,
            release_date: today,
            method: "Cash",
            reference: "",
            notes: "",
          },
          confirm_existing: true,
        },
        today,
      ),
    /Insufficient/,
  );
});
test("multiple loans require outstanding-account confirmation", () => {
  const s = setup();
  const data = {
    borrower_id: s.borrowers[0].id,
    principal: 100000,
    rate_bps: 500,
    weeks: 4,
    release_date: today,
    method: "Cash" as const,
    reference: "",
    notes: "",
  };
  assert.throws(() =>
    execute(s, { type: "loan", data, confirm_existing: false }, today),
  );
  assert.equal(
    execute(s, { type: "loan", data, confirm_existing: true }, today).loans
      .length,
    2,
  );
});
test("Manila midnight and Monday through Sunday", () => {
  assert.equal(manilaToday(new Date("2026-12-20T15:59:59Z")), "2026-12-20");
  assert.equal(manilaToday(new Date("2026-12-20T16:00:00Z")), "2026-12-21");
  assert.deepEqual(rangeFor("This Week", today), [today, addDays(today, 6)]);
});
test("collection efficiency attributes payment to actual installment period", () => {
  const s = pay(setup(), 350000, release);
  const a = summary(s, [today, today], today);
  assert.equal(a.collections, 0);
  assert.equal(a.expected, 300000);
  assert.equal(a.settled, 300000);
  assert.equal(a.efficiency, 100);
  assert.equal(summary(s, ["2026-12-01", "2026-12-01"], today).efficiency, 0);
});
test("notification resolution after overdue installment payment", () => {
  const s = setup(4, 1000000, "2026-12-13");
  assert.ok(installmentDetails(s, today).some((r) => r.daysOverdue));
  const after = pay(s, 300000);
  assert.ok(!installmentDetails(after, today).some((r) => r.daysOverdue));
  assert.equal(loanDetails(after, today)[0].status, "Active");
});
test("expense and capital reversals are auditable", () => {
  let s = setup();
  s = execute(
    s,
    {
      type: "expense",
      data: {
        date: today,
        category: "Other",
        description: "Fee",
        amount: 10000,
        method: "Cash",
        notes: "",
      },
    },
    today,
  );
  s = execute(
    s,
    {
      type: "reverse",
      entity: "expense",
      id: s.expenses[0].id,
      reason: "Duplicate",
    },
    today,
  );
  assert.equal(cash(s), 9000000);
  assert.equal(s.audit.at(-1)?.reason, "Duplicate");
  assert.throws(() =>
    execute(
      s,
      {
        type: "reverse",
        entity: "capital",
        id: s.capital[0].id,
        reason: "Correction",
      },
      today,
    ),
  );
});
test("overpayment allocation rejects concurrent-equivalent second charge", () => {
  const s = pay(setup(), 1100000);
  assert.throws(() =>
    allocate(
      s.installments,
      [
        ...s.payments,
        { ...s.payments[0], id: "second", ref: "PAY-999999", amount: 200000 },
      ],
      true,
    ),
  );
});
test("demo contains required fictional records and notifications", () => {
  const s = demoState(today);
  assert.equal(s.borrowers.length, 10);
  assert.equal(s.loans.length, 15);
  assert.ok(loanDetails(s, today).some((l) => l.status === "Fully Paid"));
  assert.ok(
    installmentDetails(s, today).some(
      (s) => s.timing === "Due Today" && s.remaining,
    ),
  );
  assert.ok(
    installmentDetails(s, today).some(
      (s) => s.timing === "Due Tomorrow" && s.remaining,
    ),
  );
  assert.ok(installmentDetails(s, today).some((s) => s.daysOverdue));
});
test("Excel export produces ZIP workbook and CSV quotes fields", async () => {
  const x = reportBlob(
    [
      ["Name", "Amount"],
      ["Fictional, Person", 100],
    ],
    "xlsx",
  );
  const bytes = new Uint8Array(await x.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [80, 75, 3, 4]);
  assert.ok(
    (await reportBlob([["a,b", 'x"y']], "csv").text()).includes('"a,b","x""y"'),
  );
});
