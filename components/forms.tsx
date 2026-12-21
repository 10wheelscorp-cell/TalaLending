"use client";
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Plus,
} from "lucide-react";
import {
  State,
  Command,
  Borrower,
  Method,
  METHODS,
  CATEGORIES,
  Settings,
  nameOf,
  Payment,
} from "@/lib/model";
import {
  centavos,
  cash,
  execute,
  loanDetails,
  peso,
  schedule,
  sum,
  InstallmentDetail,
} from "@/lib/finance";
import { dateLabel, manilaToday } from "@/lib/dates";
import { Badge, Field, Table, Empty } from "./ui/primitives";
import { Button } from "./ui/button";
type Submit = (command: Command) => Promise<State | null>;
const value = (f: FormData, key: string) => String(f.get(key) || "");
const method = (f: FormData) => value(f, "method") as Method;
const MethodInput = ({ initial = "Cash" }: { initial?: string }) => (
  <select name="method" defaultValue={initial}>
    {METHODS.map((x) => (
      <option key={x}>{x}</option>
    ))}
  </select>
);
export function BorrowerForm({
  borrower,
  onSubmit,
  onDone,
}: {
  borrower?: Borrower;
  onSubmit: Submit;
  onDone: (borrower: Borrower) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const f = new FormData(e.currentTarget);
        const data = {
          first_name: value(f, "first_name"),
          middle_name: value(f, "middle_name"),
          last_name: value(f, "last_name"),
          nickname: value(f, "nickname"),
          mobile: value(f, "mobile"),
          email: value(f, "email"),
          address: value(f, "address"),
          method: method(f),
          notes: value(f, "notes"),
          ...(borrower ? { id: borrower.id } : {}),
        };
        const result = await onSubmit({ type: "borrower", data });
        if (result) {
          const saved =
            result.borrowers.find((b) => b.id === borrower?.id) ??
            result.borrowers.at(-1);
          if (saved) onDone(saved);
        }
        setBusy(false);
      }}
    >
      <div className="form-grid">
        {[
          ["first_name", "First name"],
          ["middle_name", "Middle name (optional)"],
          ["last_name", "Last name"],
          ["nickname", "Nickname (optional)"],
          ["mobile", "Mobile number"],
          ["email", "Email (optional)"],
          ["address", "Home address (optional)"],
        ].map(([key, label]) => (
          <Field key={key} label={label} wide={key === "address"}>
            <input
              name={key}
              required={["first_name", "last_name", "mobile"].includes(key)}
              type={
                key === "email" ? "email" : key === "mobile" ? "tel" : "text"
              }
              defaultValue={(borrower?.[key as keyof Borrower] as string) || ""}
            />
          </Field>
        ))}
        <Field label="Preferred payment method">
          <MethodInput initial={borrower?.method} />
        </Field>
        <Field label="Notes" wide>
          <textarea name="notes" defaultValue={borrower?.notes} />
        </Field>
      </div>
      <div className="form-actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save borrower"}
        </Button>
      </div>
    </form>
  );
}
export function LoanForm({
  state,
  onSubmit,
  onDone,
  onAddBorrower,
  initial,
}: {
  state: State;
  onSubmit: Submit;
  onDone: () => void;
  onAddBorrower: () => void;
  initial?: string;
}) {
  const today = manilaToday();
  const [borrower, setBorrower] = useState(initial || "");
  const [amount, setAmount] = useState("");
  const [release, setRelease] = useState(today);
  const [weeks, setWeeks] = useState(state.settings.weeks);
  const [rate, setRate] = useState(String(state.settings.rate_bps / 100));
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState<Command | null>(null);
  const [busy, setBusy] = useState(false);
  let rows: ReturnType<typeof schedule> = [];
  let principal = 0;
  try {
    principal = centavos(amount);
    rows = schedule(principal, centavos(rate), weeks, release);
  } catch {}
  const existing = loanDetails(state).filter(
    (l) => l.borrower_id === borrower && l.outstanding,
  );
  const interest = sum(rows, (r) => r.interest);
  const insufficient = principal > cash(state);
  return (
    <form
      onChange={() => setConfirm(false)}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rows.length || insufficient) return;
        const f = new FormData(e.currentTarget);
        const cmd: Command = {
          type: "loan",
          data: {
            borrower_id: borrower,
            principal,
            rate_bps: centavos(rate),
            weeks,
            release_date: release,
            method: method(f),
            reference: value(f, "reference"),
            notes: value(f, "notes"),
          },
          confirm_existing: true,
        };
        setPending(cmd);
        setConfirm(true);
      }}
    >
      <div className="form-grid">
        <Field label="Borrower" wide>
          <div className="inline-input">
            <select
              required
              value={borrower}
              onChange={(e) => {
                setBorrower(e.target.value);
                setConfirm(false);
              }}
            >
              <option value="">Select borrower</option>
              {state.borrowers
                .filter((b) => !b.archived)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {nameOf(b)} · {b.ref}
                  </option>
                ))}
            </select>
            <Button variant="outline" type="button" onClick={onAddBorrower}>
              <Plus size={16} /> New
            </Button>
          </div>
        </Field>
        <Field label="Principal amount (₱)">
          <input
            type="number"
            step=".01"
            min=".01"
            required
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setConfirm(false);
            }}
            placeholder="10,000.00"
          />
        </Field>
        <Field label="Release date">
          <input
            type="date"
            required
            max={today}
            value={release}
            onChange={(e) => {
              setRelease(e.target.value);
              setConfirm(false);
            }}
          />
        </Field>
        <Field label="Number of weeks">
          <input
            type="number"
            min={1}
            max={state.settings.max_weeks}
            required
            value={weeks}
            onChange={(e) => {
              setWeeks(Number(e.target.value));
              setConfirm(false);
            }}
          />
        </Field>
        <Field label="Weekly flat interest (%)">
          <input
            type="number"
            min="0"
            max="100"
            step=".01"
            required
            value={rate}
            onChange={(e) => {
              setRate(e.target.value);
              setConfirm(false);
            }}
          />
        </Field>
        <Field label="Disbursement method">
          <MethodInput />
        </Field>
        <Field label="Transaction reference (optional)">
          <input name="reference" />
        </Field>
        <Field label="Notes (optional)" wide>
          <textarea name="notes" />
        </Field>
      </div>
      {existing.length > 0 && (
        <div className="warning-box">
          <AlertTriangle size={19} /> This borrower has {existing.length}{" "}
          outstanding loan(s), with a balance of{" "}
          {peso(sum(existing, (l) => l.outstanding))}. Confirm the additional
          loan before release.
        </div>
      )}
      {insufficient && (
        <div className="warning-box">
          <AlertTriangle size={18} /> Insufficient available cash. Available for
          lending is {peso(cash(state))}. Add capital before releasing this
          loan.
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="preview-box">
            <div>
              <span>Amount to release</span>
              <strong>{peso(principal)}</strong>
            </div>
            <div>
              <span>Weekly interest</span>
              <strong>{peso(rows[0].interest)}</strong>
            </div>
            <div>
              <span>Total interest</span>
              <strong>{peso(interest)}</strong>
            </div>
            <div>
              <span>Total payable</span>
              <strong>{peso(principal + interest)}</strong>
            </div>
            <div>
              <span>Weekly payment (first)</span>
              <strong>{peso(rows[0].principal + rows[0].interest)}</strong>
            </div>
            <div>
              <span>First / final due</span>
              <strong className="small">
                {dateLabel(rows[0].due_date, true)} –{" "}
                {dateLabel(rows.at(-1)?.due_date, true)}
              </strong>
            </div>
          </div>
          <h3>Repayment schedule</h3>
          <Table
            headers={[
              "Week",
              "Due date",
              "Principal",
              "Interest",
              "Installment",
              "Paid",
              "Remaining",
              "Status",
            ]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.week}</td>
                <td>{dateLabel(r.due_date, true)}</td>
                <td>{peso(r.principal)}</td>
                <td>{peso(r.interest)}</td>
                <td>{peso(r.principal + r.interest)}</td>
                <td>{peso(0)}</td>
                <td>{peso(r.principal + r.interest)}</td>
                <td>
                  <Badge value="Unpaid" />
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}
      {confirm && pending?.type === "loan" ? (
        <div className="confirm-box">
          <h3>Confirm loan release</h3>
          <p>
            Release {peso(pending.data.principal)} to{" "}
            {nameOf(
              state.borrowers.find((b) => b.id === pending.data.borrower_id),
            )}
            ? The repayment schedule and capital disbursement will be posted
            together.
          </p>
          <div className="form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirm(false)}
            >
              Review
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (await onSubmit(pending)) onDone();
                setBusy(false);
              }}
            >
              Confirm release
            </Button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <Button type="submit" disabled={!rows.length || insufficient}>
            Review and release <ArrowRight size={16} />
          </Button>
        </div>
      )}
    </form>
  );
}
export function PaymentForm({
  state,
  onSubmit,
  onDone,
  initial,
}: {
  state: State;
  onSubmit: Submit;
  onDone: (p: Payment) => void;
  initial?: string;
}) {
  const today = manilaToday();
  const loans = loanDetails(state, today).filter(
    (l) => l.outstanding > 0 && !l.cancelled,
  );
  const [loanId, setLoanId] = useState(initial || "");
  const [borrower, setBorrower] = useState(
    loans.find((l) => l.id === initial)?.borrower_id || "",
  );
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [requestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Command | null>(null);
  const l = loans.find((l) => l.id === loanId);
  let preview: State | null = null;
  let error = "";
  let principal = 0,
    interest = 0;
  try {
    if (l && amount && centavos(amount) > 0) {
      preview = execute(
        state,
        {
          type: "payment",
          data: {
            loan_id: l.id,
            date,
            amount: centavos(amount),
            method: "Cash",
            reference: "",
            notes: "",
          },
          request_id: requestId,
        },
        today,
      );
      const payment = preview.payments.find((p) => p.request_id === requestId);
      const a = preview.allocations.filter((x) => x.payment_id === payment?.id);
      principal = sum(a, (x) => x.principal);
      interest = sum(a, (x) => x.interest);
    }
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <form
      onChange={() => setReview(null)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!preview) return;
        const f = new FormData(e.currentTarget);
        setReview({
          type: "payment",
          data: {
            loan_id: loanId,
            date,
            amount: centavos(amount),
            method: method(f),
            notes: value(f, "notes"),
            reference: value(f, "reference"),
          },
          request_id: requestId,
        });
      }}
    >
      <div className="form-grid">
        <Field label="Borrower">
          <select
            required
            value={borrower}
            onChange={(e) => {
              setBorrower(e.target.value);
              setLoanId("");
              setAmount("");
              setReview(null);
            }}
          >
            <option value="">Select borrower</option>
            {state.borrowers
              .filter((b) => loans.some((l) => l.borrower_id === b.id))
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {nameOf(b)}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Loan">
          <select
            required
            value={loanId}
            onChange={(e) => {
              setLoanId(e.target.value);
              setReview(null);
              setAmount("");
            }}
          >
            <option value="">Select loan</option>
            {loans
              .filter((x) => !borrower || x.borrower_id === borrower)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.ref} · {peso(x.outstanding)}
                </option>
              ))}
          </select>
        </Field>
      </div>
      {l && (
        <>
          <div className="preview-box">
            <div>
              <span>Original principal</span>
              <strong>{peso(l.principal)}</strong>
            </div>
            <div>
              <span>Contracted interest</span>
              <strong>{peso(l.interest)}</strong>
            </div>
            <div>
              <span>Total payable</span>
              <strong>{peso(l.principal + l.interest)}</strong>
            </div>
            <div>
              <span>Total paid</span>
              <strong>{peso(l.paid)}</strong>
            </div>
            <div>
              <span>Outstanding</span>
              <strong>{peso(l.outstanding)}</strong>
            </div>
            <div>
              <span>Currently due</span>
              <strong>{peso(l.currentDue)}</strong>
            </div>
            <div>
              <span>Overdue</span>
              <strong>{peso(l.overdue)}</strong>
            </div>
            <div>
              <span>Next due</span>
              <strong className="small">{dateLabel(l.nextDue, true)}</strong>
            </div>
          </div>
          <div className="quick-amounts">
            {[
              [
                "Current installment",
                l.installments.find((x) => x.remaining)?.remaining || 0,
              ],
              ["All amounts due", l.currentDue],
              ["Full remaining balance", l.outstanding],
            ].map(([label, n]) => (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!n}
                key={label}
                onClick={() => {
                  setAmount((Number(n) / 100).toFixed(2));
                  setReview(null);
                }}
              >
                {label}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setAmount("");
                setReview(null);
              }}
            >
              Custom amount
            </Button>
          </div>
        </>
      )}
      <div className="form-grid">
        <Field label="Payment date">
          <input
            type="date"
            required
            max={today}
            min={l?.release_date}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setReview(null);
            }}
          />
        </Field>
        <Field label="Amount received (₱)">
          <input
            type="number"
            min=".01"
            step=".01"
            required
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setReview(null);
            }}
          />
        </Field>
        <Field label="Payment method">
          <MethodInput />
        </Field>
        <Field label="Reference no. (optional)">
          <input name="reference" />
        </Field>
        <Field label="Notes" wide>
          <textarea name="notes" />
        </Field>
      </div>
      {error && <div className="warning-box">{error}</div>}
      {preview && (
        <div className="preview-box">
          <div>
            <span>Principal applied</span>
            <strong>{peso(principal)}</strong>
          </div>
          <div>
            <span>Interest applied</span>
            <strong>{peso(interest)}</strong>
          </div>
          <div>
            <span>Remaining balance</span>
            <strong>
              {peso((l?.outstanding || 0) - principal - interest)}
            </strong>
          </div>
        </div>
      )}
      {review ? (
        <div className="confirm-box">
          <h3>Confirm payment</h3>
          <p>
            Post {review.type === "payment" ? peso(review.data.amount) : ""} to{" "}
            {l?.ref}? This will update the account and capital ledger.
          </p>
          <div className="form-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReview(null)}
            >
              Review
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const result = await onSubmit(review);
                if (result) {
                  const p = result.payments.find(
                    (p) => p.request_id === requestId,
                  );
                  if (p) onDone(p);
                }
                setBusy(false);
              }}
            >
              Confirm payment
            </Button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <Button disabled={!preview} type="submit">
            Review payment <ArrowRight size={16} />
          </Button>
        </div>
      )}
    </form>
  );
}
export function TransactionForm({
  type,
  onSubmit,
  onDone,
}: {
  type: "capital" | "expense";
  onSubmit: Submit;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const f = new FormData(e.currentTarget);
        try {
          const common = {
            date: value(f, "date"),
            amount: centavos(value(f, "amount")),
            notes: value(f, "notes"),
          };
          const cmd: Command =
            type === "capital"
              ? {
                  type: "capital",
                  data: {
                    ...common,
                    type: value(f, "kind") as State["capital"][number]["type"],
                  },
                }
              : {
                  type: "expense",
                  data: {
                    ...common,
                    description: value(f, "description"),
                    category: value(f, "category"),
                    method: method(f),
                  },
                };
          if (await onSubmit(cmd)) onDone();
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-grid">
        <Field label="Transaction date">
          <input
            name="date"
            type="date"
            required
            defaultValue={manilaToday()}
            max={manilaToday()}
          />
        </Field>
        <Field label="Amount (₱)">
          <input
            name="amount"
            type="number"
            min=".01"
            max="1000000000"
            step=".01"
            required
          />
        </Field>
        {type === "capital" ? (
          <Field label="Transaction type" wide>
            <select name="kind">
              {[
                "Initial Capital",
                "Additional Capital",
                "Capital Withdrawal",
                "Owner's Withdrawal",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Category">
              <select name="category">
                {CATEGORIES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Payment method">
              <MethodInput />
            </Field>
            <Field label="Description" wide>
              <input required name="description" />
            </Field>
          </>
        )}
        <Field label="Notes" wide>
          <textarea name="notes" />
        </Field>
      </div>
      <div className="form-actions">
        <Button disabled={busy}>Post transaction</Button>
      </div>
    </form>
  );
}
export function CorrectionForm({
  entity,
  id,
  onSubmit,
  onDone,
}: {
  entity: "payment" | "expense" | "capital" | "loan";
  id: string;
  onSubmit: Submit;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const f = new FormData(e.currentTarget);
        if (
          await onSubmit({
            type: "reverse",
            entity,
            id,
            reason: value(f, "reason"),
          })
        )
          onDone();
        setBusy(false);
      }}
    >
      <div className="warning-box">
        <AlertTriangle size={18} /> This correction will recalculate financial
        records and be recorded in the audit trail.
      </div>
      <Field label="Reason for correction">
        <textarea name="reason" required autoFocus />
      </Field>
      <div className="form-actions">
        <Button variant="danger" disabled={busy}>
          Confirm {entity === "loan" ? "cancellation" : "reversal"}
        </Button>
      </div>
    </form>
  );
}
export function NoteForm({
  state,
  row,
  onSubmit,
  onDone,
}: {
  state: State;
  row: InstallmentDetail;
  onSubmit: Submit;
  onDone: () => void;
}) {
  const loan = state.loans.find((l) => l.id === row.loan_id)!;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (
          await onSubmit({
            type: "note",
            data: {
              borrower_id: loan.borrower_id,
              loan_id: loan.id,
              installment_id: row.id,
              date: manilaToday(),
              type: value(f, "type"),
              notes: value(f, "notes"),
              promised_date: value(f, "promised") || null,
            },
          })
        )
          onDone();
      }}
    >
      <div className="form-grid">
        <Field label="Follow-up type">
          <select name="type">
            {[
              "Contacted borrower",
              "Promised to pay",
              "Partial payment received",
              "Requested extension",
              "No response",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="Promised payment date">
          <input type="date" name="promised" />
        </Field>
        <Field label="Collection notes" wide>
          <textarea name="notes" required />
        </Field>
      </div>
      <div className="form-actions">
        <Button>Save follow-up</Button>
      </div>
    </form>
  );
}
export function Receipt({
  state,
  payment,
}: {
  state: State;
  payment: Payment;
}) {
  const loan = loanDetails(state).find((l) => l.id === payment.loan_id);
  if (!loan) return <Empty />;
  const a = state.allocations.filter((x) => x.payment_id === payment.id);
  const posted = state.payments.filter(
    (p) => p.loan_id === loan.id && !p.reversed,
  );
  const order = (p: Payment) => `${p.date}:${p.created_at}:${p.ref}`;
  const priorIds = new Set(
    posted.filter((p) => order(p) <= order(payment)).map((p) => p.id),
  );
  const applied = state.allocations.filter((allocation) =>
    priorIds.has(allocation.payment_id),
  );
  const contract = state.installments.filter((i) => i.loan_id === loan.id);
  const outstandingAfter =
    sum(contract, (i) => i.principal + i.interest) -
    sum(applied, (a) => a.principal + a.interest);
  const nextDueAfter = contract.find(
    (i) =>
      i.principal + i.interest >
      sum(
        applied.filter((a) => a.installment_id === i.id),
        (a) => a.principal + a.interest,
      ),
  )?.due_date;
  return (
    <div>
      <div className="receipt print-area">
        <CheckCircle2 size={42} className="green-text" />
        <h2>{state.settings.name} · Payment receipt</h2>
        <p>
          {payment.ref} · {dateLabel(payment.date)}
        </p>
        <h1>{peso(payment.amount)}</h1>
        <dl>
          {[
            [
              "Borrower",
              nameOf(state.borrowers.find((b) => b.id === loan.borrower_id)),
            ],
            ["Loan", loan.ref],
            ["Principal applied", peso(sum(a, (x) => x.principal))],
            ["Interest applied", peso(sum(a, (x) => x.interest))],
            [
              payment.reversed
                ? "Current remaining balance"
                : "Balance after payment",
              peso(payment.reversed ? loan.outstanding : outstandingAfter),
            ],
            [
              "Next due date",
              dateLabel(payment.reversed ? loan.nextDue : nextDueAfter),
            ],
            ["Payment method", payment.method],
            ["Status", payment.reversed ? "Reversed" : "Received"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="form-actions">
        <Button onClick={() => window.print()}>
          <Printer size={16} /> Print / save PDF
        </Button>
      </div>
    </div>
  );
}
export function SettingsForm({
  state,
  onSubmit,
  onDemo,
  demo,
}: {
  state: State;
  onSubmit: Submit;
  onDemo: (load: boolean) => void;
  demo: boolean;
}) {
  const [settings, setSettings] = useState<Settings>(state.settings);
  const [review, setReview] = useState(false);
  const update = <K extends keyof Settings>(key: K, v: Settings[K]) => {
    setSettings((s) => ({ ...s, [key]: v }));
    setReview(false);
  };
  return (
    <>
      <form
        className="panel settings-panel"
        onSubmit={(e) => {
          e.preventDefault();
          setReview(true);
        }}
      >
        <h2>Business settings</h2>
        <div className="form-grid">
          <Field label="Business name">
            <input
              required
              value={settings.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </Field>
          <Field label="Contact information">
            <input
              value={settings.contact}
              onChange={(e) => update("contact", e.target.value)}
            />
          </Field>
          <Field label="Business logo URL" wide>
            <input
              type="url"
              value={settings.logo}
              onChange={(e) => update("logo", e.target.value)}
            />
          </Field>
          <Field label="Currency">
            <input value="PHP · Philippine Peso" readOnly />
          </Field>
          <Field label="Timezone">
            <input value="Asia/Manila" readOnly />
          </Field>
        </div>
        <h2>Loan rules</h2>
        <div className="form-grid">
          <Field label="Default weekly interest (%)">
            <input
              type="number"
              min="0"
              max="100"
              step=".01"
              value={settings.rate_bps / 100}
              onChange={(e) =>
                update("rate_bps", Math.round(Number(e.target.value) * 100))
              }
            />
          </Field>
          <Field label="Default duration (weeks)">
            <input
              type="number"
              min="1"
              max={settings.max_weeks}
              value={settings.weeks}
              onChange={(e) => update("weeks", Number(e.target.value))}
            />
          </Field>
          <Field label="Maximum duration">
            <input
              type="number"
              min="1"
              max="104"
              value={settings.max_weeks}
              onChange={(e) => update("max_weeks", Number(e.target.value))}
            />
          </Field>
          <Field label="Early payment">
            <select
              value={String(settings.allow_advance)}
              onChange={(e) =>
                update("allow_advance", e.target.value === "true")
              }
            >
              <option value="true">
                Allowed · contracted interest payable
              </option>
              <option value="false">Only due installments allowed</option>
            </select>
          </Field>
          <Field label="Payment allocation">
            <input readOnly value="Oldest first · interest then principal" />
          </Field>
          <Field label="Interest calculation">
            <input readOnly value="Flat interest · original principal" />
          </Field>
        </div>
        <p className="muted">
          No advance interest, late fees, penalties, or interest after the
          original term. Rule changes apply to new loans only.
        </p>
        <h2>Notification settings</h2>
        <div className="form-grid">
          <Field label="Upcoming reminder days">
            <input
              type="number"
              min="1"
              max="30"
              value={settings.upcoming_days}
              onChange={(e) => update("upcoming_days", Number(e.target.value))}
            />
          </Field>
          <div className="checks">
            {(["popup", "due_today", "overdue"] as const).map((key, i) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(e) => update(key, e.target.checked)}
                />
                {
                  [
                    "Show login pop-up",
                    "Due today reminders",
                    "Overdue reminders",
                  ][i]
                }
              </label>
            ))}
          </div>
          {(["today", "overdue", "upcoming"] as const).map((key) => (
            <Field
              key={key}
              label={`${key[0].toUpperCase() + key.slice(1)} reminder template`}
              wide
            >
              <textarea
                value={settings.templates[key]}
                onChange={(e) =>
                  update("templates", {
                    ...settings.templates,
                    [key]: e.target.value,
                  })
                }
              />
            </Field>
          ))}
        </div>
        {review ? (
          <div className="confirm-box">
            <p>
              Confirm updated business and financial settings. Existing loan
              terms will be preserved.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setReview(false)}
            >
              Review
            </Button>{" "}
            <Button
              type="button"
              onClick={async () => {
                if (await onSubmit({ type: "settings", data: settings }))
                  setReview(false);
              }}
            >
              Confirm settings
            </Button>
          </div>
        ) : (
          <div className="form-actions">
            <Button>Review settings</Button>
          </div>
        )}
      </form>
      {demo && (
        <div className="panel settings-panel">
          <h2>Fictional demo data</h2>
          <p>
            Load a new sample set or clear the local demo workspace. No
            production database is connected.
          </p>
          <div className="row-actions">
            <Button variant="outline" onClick={() => onDemo(true)}>
              Reload sample data
            </Button>
            <Button variant="danger" onClick={() => onDemo(false)}>
              Clear demo data
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
