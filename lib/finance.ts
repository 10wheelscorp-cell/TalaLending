import { addDays, daysBetween, inRange, manilaToday, rangeFor } from "./dates";
import {
  Allocation,
  Command,
  Installment,
  Loan,
  Payment,
  State,
  METHODS,
  repaymentRules,
} from "./model";
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
export const sum = <T>(rows: T[], fn: (r: T) => number) =>
  rows.reduce((total, row) => total + fn(row), 0);
export const peso = (centavos: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
  }).format(centavos / 100);
export function centavos(value: string | number) {
  const text = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text))
    throw Error("Enter a valid amount with up to two decimal places.");
  const [whole, dec = ""] = text.split(".");
  const n = Number(BigInt(whole) * 100n + BigInt(dec.padEnd(2, "0")));
  if (!Number.isSafeInteger(n) || n > 100000000000)
    throw Error("Amount exceeds the supported limit.");
  return n;
}
const round = (n: bigint, d: bigint) => Number((n + d / 2n) / d);
export function schedule(
  principal: number,
  rate: number,
  weeks: number,
  release: string,
  loanId = "preview",
): Installment[] {
  if (
    !Number.isSafeInteger(principal) ||
    principal < 1 ||
    principal > 100000000000 ||
    !Number.isInteger(rate) ||
    rate < 0 ||
    rate > 10000 ||
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > 104
  )
    throw Error("Invalid loan amount, rate or duration.");
  const interest = round(
    BigInt(principal) * BigInt(rate) * BigInt(weeks),
    10000n,
  );
  // Round cumulative targets to the nearest centavo, with the final target exact.
  const regularPrincipal = round(BigInt(principal), BigInt(weeks));
  const regularInterest = round(BigInt(principal) * BigInt(rate), 10000n);
  let p = principal,
    i = interest;
  return Array.from({ length: weeks }, (_, index) => {
    const final = index === weeks - 1;
    const principalDue = final ? p : Math.min(p, regularPrincipal);
    const interestDue = final ? i : Math.min(i, regularInterest);
    p -= principalDue;
    i -= interestDue;
    return {
      id: `${loanId}-${index + 1}`,
      loan_id: loanId,
      week: index + 1,
      due_date: addDays(release, (index + 1) * 7),
      principal: principalDue,
      interest: interestDue,
    };
  });
}
export function allocate(
  installments: Installment[],
  payments: Payment[],
  allowAdvance = true,
): Allocation[] {
  const rows = [...installments]
    .sort((a, b) => a.week - b.week)
    .map((s) => ({ ...s, p: s.principal, i: s.interest }));
  const result: Allocation[] = [];
  const ordered = payments
    .filter((p) => !p.reversed)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.created_at.localeCompare(b.created_at) ||
        a.ref.localeCompare(b.ref),
    );
  for (const payment of ordered) {
    let remaining = payment.amount;
    for (const row of rows) {
      if (!remaining) break;
      if (!allowAdvance && row.due_date > payment.date) break;
      const interest = Math.min(remaining, row.i);
      remaining -= interest;
      row.i -= interest;
      const principal = Math.min(remaining, row.p);
      remaining -= principal;
      row.p -= principal;
      if (interest || principal)
        result.push({
          payment_id: payment.id,
          installment_id: row.id,
          principal,
          interest,
        });
    }
    if (remaining)
      throw Error("Payment exceeds the eligible outstanding balance.");
  }
  return result;
}
export function rebuild(state: State, loan: Loan) {
  const rows = state.installments.filter((x) => x.loan_id === loan.id);
  const keys = new Set(rows.map((x) => x.id));
  state.allocations = state.allocations
    .filter((a) => !keys.has(a.installment_id))
    .concat(
      allocate(
        rows,
        state.payments.filter((p) => p.loan_id === loan.id),
        loan.allow_advance,
      ),
    );
}
export function installmentDetails(state: State, today = manilaToday()) {
  return state.installments
    .filter((s) => !state.loans.find((l) => l.id === s.loan_id)?.cancelled)
    .map((s) => {
      const a = state.allocations.filter((a) => a.installment_id === s.id);
      const principalPaid = sum(a, (x) => x.principal);
      const interestPaid = sum(a, (x) => x.interest);
      const paid = principalPaid + interestPaid;
      const total = s.principal + s.interest;
      const remaining = total - paid;
      const days = daysBetween(s.due_date, today);
      return {
        ...s,
        principalPaid,
        interestPaid,
        paid,
        total,
        remaining,
        daysOverdue: remaining > 0 ? Math.max(0, days) : 0,
        progress:
          remaining === 0 ? "Fully Paid" : paid ? "Partially Paid" : "Unpaid",
        timing:
          days > 0
            ? "Overdue"
            : days === 0
              ? "Due Today"
              : days === -1
                ? "Due Tomorrow"
                : "Upcoming",
      };
    });
}
export type InstallmentDetail = ReturnType<typeof installmentDetails>[number];
export function loanDetails(state: State, today = manilaToday()) {
  const rows = installmentDetails(state, today);
  return state.loans.map((l) => {
    const installments = rows.filter((s) => s.loan_id === l.id);
    const outstanding = sum(installments, (s) => s.remaining);
    const outstandingPrincipal = sum(
      installments,
      (s) => s.principal - s.principalPaid,
    );
    const interest = sum(
      state.installments.filter((s) => s.loan_id === l.id),
      (s) => s.interest,
    );
    const paid = sum(installments, (s) => s.paid);
    const overdue = sum(
      installments.filter((s) => s.daysOverdue > 0),
      (s) => s.remaining,
    );
    return {
      ...l,
      installments,
      outstanding,
      outstandingPrincipal,
      interest,
      paid,
      overdue,
      currentDue: sum(
        installments.filter((s) => s.due_date <= today),
        (s) => s.remaining,
      ),
      nextDue: installments.find((s) => s.remaining > 0)?.due_date,
      status: l.cancelled
        ? "Cancelled"
        : outstanding === 0
          ? "Fully Paid"
          : overdue
            ? "Overdue"
            : "Active",
    };
  });
}
export function ledger(state: State) {
  const originals = [
    ...state.capital.map((x) => ({
      id: x.id,
      date: x.date,
      created_at: x.created_at,
      description: x.type,
      delta: x.type.includes("Withdrawal") ? -x.amount : x.amount,
      kind: "capital",
      corrected: x.reversed,
    })),
    ...state.loans.map((x) => ({
      id: x.id,
      date: x.release_date,
      created_at: x.created_at,
      description: `Loan release · ${x.ref}`,
      delta: -x.principal,
      kind: "loan",
      corrected: x.cancelled,
    })),
    ...state.payments.map((x) => ({
      id: x.id,
      date: x.date,
      created_at: x.created_at,
      description: `Collection · ${x.ref}`,
      delta: x.amount,
      kind: "payment",
      corrected: x.reversed,
    })),
    ...state.expenses.map((x) => ({
      id: x.id,
      date: x.date,
      created_at: x.created_at,
      description: x.description,
      delta: -x.amount,
      kind: "expense",
      corrected: x.reversed,
    })),
  ];
  const corrections = originals
    .filter((x) => x.corrected)
    .map((x) => {
      const audit = state.audit.find(
        (a) => a.entity_id === x.id && a.action === `reverse ${x.kind}`,
      );
      const date = audit ? manilaToday(new Date(audit.created_at)) : x.date;
      return {
        ...x,
        id: `${x.id}-reversal`,
        date,
        created_at: audit?.created_at || x.created_at,
        description: `Reversal · ${x.description}`,
        delta: -x.delta,
        kind: "reversal",
        corrected: false,
      };
    });
  const rows = [...originals, ...corrections].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at),
  );
  let balance = 0;
  return rows.map((x) => ({ ...x, balance: (balance += x.delta) }));
}
export const cash = (state: State) => sum(ledger(state), (r) => r.delta);
export function summary(
  state: State,
  range: [string, string],
  today = manilaToday(),
) {
  const loans = loanDetails(state, today).filter((l) => !l.cancelled);
  const installments = installmentDetails(state, today);
  const payments = state.payments.filter(
    (p) => !p.reversed && inRange(p.date, range),
  );
  const allocations = state.allocations.filter((a) =>
    payments.some((p) => p.id === a.payment_id),
  );
  const expenses = state.expenses.filter(
    (e) => !e.reversed && inRange(e.date, range),
  );
  const due = installments.filter((s) => inRange(s.due_date, range));
  const weekly = rangeFor("This Week", today);
  const weeklyDue = installments.filter((s) => inRange(s.due_date, weekly));
  const expected = sum(due, (s) => s.total);
  const settled = sum(due, (s) => s.paid);
  const principal = sum(allocations, (a) => a.principal);
  const interest = sum(allocations, (a) => a.interest);
  const expense = sum(expenses, (e) => e.amount);
  return {
    capital: sum(
      state.capital.filter(
        (c) =>
          !c.reversed &&
          [
            "Initial Capital",
            "Additional Capital",
            "Capital Withdrawal",
          ].includes(c.type),
      ),
      (c) => (c.type === "Capital Withdrawal" ? -c.amount : c.amount),
    ),
    cash: cash(state),
    released: sum(
      loans.filter((l) => inRange(l.release_date, range)),
      (l) => l.principal,
    ),
    outstandingPrincipal: sum(loans, (l) => l.outstandingPrincipal),
    receivables: sum(loans, (l) => l.outstanding),
    collections: sum(payments, (p) => p.amount),
    principal,
    interest,
    remainingInterest: sum(
      loans,
      (l) => l.outstanding - l.outstandingPrincipal,
    ),
    expense,
    result: interest - expense,
    overdue: sum(
      installments.filter((s) => s.daysOverdue),
      (s) => s.remaining,
    ),
    borrowers: state.borrowers.length,
    activeBorrowers: new Set(
      loans.filter((l) => l.outstanding).map((l) => l.borrower_id),
    ).size,
    activeLoans: loans.filter((l) => l.outstanding).length,
    paidLoans: loans.filter((l) => !l.outstanding).length,
    overdueLoans: loans.filter((l) => l.overdue).length,
    dueToday: installments.filter((s) => s.due_date === today && s.remaining)
      .length,
    dueTomorrow: installments.filter(
      (s) => s.due_date === addDays(today, 1) && s.remaining,
    ).length,
    dueWeek: weeklyDue.filter((s) => s.remaining).length,
    weeklyExpected: sum(weeklyDue, (s) => s.total),
    weeklyActual: sum(
      state.payments.filter((p) => !p.reversed && inRange(p.date, weekly)),
      (p) => p.amount,
    ),
    expected,
    settled,
    efficiency: expected ? (settled / expected) * 100 : 0,
  };
}
const checkDate = (value: string, today: string) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value ||
    value > today
  )
    throw Error("Enter a valid transaction date on or before today.");
};
const checkAmount = (n: number) => {
  if (!Number.isSafeInteger(n) || n <= 0 || n > 100000000000)
    throw Error("Enter a positive amount within the supported limit.");
};
const nextRef = (prefix: string, refs: string[]) =>
  `${prefix}${String(Math.max(0, ...refs.map((r) => Number(r.split("-").at(-1)) || 0)) + 1).padStart(6, "0")}`;
export function execute(
  original: State,
  command: Command,
  today = manilaToday(),
): State {
  const state = structuredClone(original);
  const stamp = now();
  let entity: string | null = null;
  let previous: unknown = null;
  let next: unknown = null;
  let reason = "";
  if (command.type === "borrower") {
    const d = command.data;
    if (!d.first_name.trim() || !d.last_name.trim() || !d.mobile.trim())
      throw Error("First name, last name and mobile number are required.");
    const existing = state.borrowers.find((b) => b.id === d.id);
    if (d.id && !existing) throw Error("Borrower not found.");
    if (existing) {
      previous = { ...existing };
      Object.assign(existing, d);
      next = existing;
      entity = existing.id;
    } else {
      const b = {
        ...d,
        id: id(),
        ref: nextRef(
          "BRW-",
          state.borrowers.map((b) => b.ref),
        ),
        created_at: stamp,
        archived: false,
      };
      state.borrowers.push(b);
      next = b;
      entity = b.id;
    }
  }
  if (command.type === "archive") {
    const b = state.borrowers.find((b) => b.id === command.id);
    if (!b) throw Error("Borrower not found.");
    previous = { ...b };
    b.archived = !b.archived;
    next = b;
    entity = b.id;
  }
  if (command.type === "loan") {
    const d = command.data;
    checkDate(d.release_date, today);
    checkAmount(d.principal);
    if (!METHODS.includes(d.method)) throw Error("Invalid method.");
    if (d.weeks > state.settings.max_weeks)
      throw Error("Loan duration exceeds the configured limit.");
    if (!state.borrowers.some((b) => b.id === d.borrower_id && !b.archived))
      throw Error("Select an active borrower.");
    if (
      loanDetails(state, today).some(
        (l) => l.borrower_id === d.borrower_id && l.outstanding,
      ) &&
      !command.confirm_existing
    )
      throw Error("Confirm the existing outstanding loan.");
    if (cash(state) < d.principal)
      throw Error("Insufficient available capital.");
    const l = {
      ...d,
      id: id(),
      ref: nextRef(
        `LN-${d.release_date.slice(0, 4)}-`,
        state.loans.map((l) => l.ref),
      ),
      allow_advance: state.settings.allow_advance,
      repayment_rules: structuredClone(repaymentRules),
      cancelled: false,
      created_at: stamp,
    };
    state.loans.push(l);
    state.installments.push(
      ...schedule(l.principal, l.rate_bps, l.weeks, l.release_date, l.id).map(
        (s) => ({ ...s, id: id() }),
      ),
    );
    next = l;
    entity = l.id;
  }
  if (command.type === "payment") {
    if (state.requests.includes(command.request_id)) return state;
    const d = command.data;
    checkDate(d.date, today);
    checkAmount(d.amount);
    if (!METHODS.includes(d.method)) throw Error("Invalid method.");
    const loan = state.loans.find((l) => l.id === d.loan_id && !l.cancelled);
    if (!loan || d.date < loan.release_date)
      throw Error("Select a valid loan and payment date.");
    const p = {
      ...d,
      id: id(),
      ref: nextRef(
        "PAY-",
        state.payments.map((p) => p.ref),
      ),
      reversed: false,
      created_at: stamp,
      request_id: command.request_id,
    };
    state.payments.push(p);
    rebuild(state, loan);
    state.requests.push(command.request_id);
    next = p;
    entity = p.id;
  }
  if (command.type === "capital" || command.type === "expense") {
    const d = command.data;
    checkDate(d.date, today);
    checkAmount(d.amount);
    const row = { ...d, id: id(), created_at: stamp, reversed: false };
    if (command.type === "capital")
      state.capital.push({
        ...command.data,
        ...row,
      } as State["capital"][number]);
    else {
      if (!command.data.description.trim())
        throw Error("Enter an expense description.");
      state.expenses.push({
        ...command.data,
        ...row,
      } as State["expenses"][number]);
    }
    if (cash(state) < 0) throw Error("Insufficient available cash.");
    next = row;
    entity = row.id;
  }
  if (command.type === "note") {
    const d = command.data;
    if (
      !state.loans.some(
        (l) => l.id === d.loan_id && l.borrower_id === d.borrower_id,
      )
    )
      throw Error("Invalid account.");
    const row = { ...d, id: id(), created_at: stamp };
    state.notes.push(row);
    next = row;
    entity = row.id;
  }
  if (command.type === "reverse") {
    if (!command.reason.trim()) throw Error("A correction reason is required.");
    reason = command.reason;
    entity = command.id;
    if (command.entity === "loan") {
      const l = state.loans.find((l) => l.id === command.id && !l.cancelled);
      if (!l || state.payments.some((p) => p.loan_id === l.id && !p.reversed))
        throw Error("Only loans without valid payments can be cancelled.");
      previous = { ...l };
      l.cancelled = true;
      next = l;
    } else {
      const rows =
        command.entity === "payment"
          ? state.payments
          : command.entity === "capital"
            ? state.capital
            : state.expenses;
      const row = rows.find((r) => r.id === command.id && !r.reversed);
      if (!row) throw Error("Transaction not found or already reversed.");
      previous = { ...row };
      row.reversed = true;
      next = row;
      if (command.entity === "payment") {
        const loan = state.loans.find(
          (l) => l.id === (row as Payment).loan_id,
        )!;
        rebuild(state, loan);
      }
    }
    if (cash(state) < 0)
      throw Error("Correction would leave available cash negative.");
  }
  if (command.type === "settings") {
    const d = command.data;
    if (
      !d.name.trim() ||
      !Number.isInteger(d.rate_bps) ||
      d.rate_bps < 0 ||
      d.rate_bps > 10000 ||
      !Number.isInteger(d.weeks) ||
      d.weeks < 1 ||
      d.weeks > d.max_weeks ||
      !Number.isInteger(d.max_weeks) ||
      d.max_weeks > 104 ||
      d.upcoming_days < 1 ||
      d.upcoming_days > 30
    )
      throw Error("Check the settings values.");
    previous = state.settings;
    state.settings = d;
    next = d;
  }
  state.audit.push({
    id: id(),
    action:
      command.type === "reverse" ? `reverse ${command.entity}` : command.type,
    entity_id: entity,
    previous,
    next,
    reason,
    created_at: stamp,
    administrator: "Demo administrator",
  });
  return state;
}
