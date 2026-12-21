"use client";
import { useState } from "react";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Plus,
} from "lucide-react";
import { downloadReport } from "@/lib/export";
import { State, nameOf, Borrower, Payment } from "@/lib/model";
import {
  cash,
  installmentDetails,
  InstallmentDetail,
  ledger,
  loanDetails,
  peso,
  summary,
  sum,
} from "@/lib/finance";
import { addDays, dateLabel, inRange, rangeFor, weekStart } from "@/lib/dates";
import { Badge, Empty, Table, Field } from "./ui/primitives";
import { Button } from "./ui/button";
import { DueTable } from "./dashboard";
export type Reversal = (
  entity: "payment" | "expense" | "capital" | "loan",
  id: string,
) => void;
const PageToolbar = ({ children }: { children: React.ReactNode }) => (
  <div className="panel-toolbar">{children}</div>
);
function SearchBox({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}
export function Borrowers({
  state,
  onAdd,
  onOpen,
  onEdit,
  onArchive,
}: {
  state: State;
  onAdd: () => void;
  onOpen: (b: Borrower) => void;
  onEdit: (b: Borrower) => void;
  onArchive: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [sort, setSort] = useState("Name");
  const [page, setPage] = useState(0);
  const loans = loanDetails(state);
  const rows = state.borrowers
    .filter(
      (b) =>
        `${nameOf(b)} ${b.nickname} ${b.ref} ${b.mobile}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (filter === "All" ||
          (filter === "Archived" ? b.archived : !b.archived)),
    )
    .sort((a, b) =>
      sort === "Name"
        ? nameOf(a).localeCompare(nameOf(b))
        : b.created_at.localeCompare(a.created_at),
    );
  return (
    <article className="panel">
      <PageToolbar>
        <SearchBox
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(0);
          }}
          placeholder="Search borrowers, IDs or mobile"
        />
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          {["All", "Active", "Archived"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(0);
          }}
        >
          {["Name", "Newest"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <Button onClick={onAdd}>
          <Plus size={16} /> Add borrower
        </Button>
      </PageToolbar>
      {rows.length ? (
        <Table
          headers={[
            "Borrower",
            "Mobile number",
            "Total loans",
            "Outstanding",
            "Date added",
            "Status",
            "Actions",
          ]}
        >
          {rows.slice(page * 10, (page + 1) * 10).map((b) => {
            const l = loans.filter((l) => l.borrower_id === b.id);
            return (
              <tr key={b.id}>
                <td>
                  <button className="table-link" onClick={() => onOpen(b)}>
                    {nameOf(b)}
                  </button>
                  <small>{b.ref}</small>
                </td>
                <td>{b.mobile}</td>
                <td>{l.length}</td>
                <td className="strong">{peso(sum(l, (x) => x.outstanding))}</td>
                <td>{dateLabel(b.created_at, true)}</td>
                <td>
                  <Badge value={b.archived ? "Archived" : "Active"} />
                </td>
                <td>
                  <div className="row-actions">
                    <Button variant="ghost" size="sm" onClick={() => onEdit(b)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onArchive(b.id)}
                    >
                      {b.archived ? "Restore" : "Archive"}
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <Empty />
      )}
      <div className="pagination">
        <span>
          {rows.length} borrower(s) · Page {page + 1} of{" "}
          {Math.max(1, Math.ceil(rows.length / 10))}
        </span>
        <Button
          variant="outline"
          size="icon"
          disabled={!page}
          onClick={() => setPage((p) => p - 1)}
          aria-label="Previous"
        >
          <ChevronLeft size={16} />
        </Button>
        <Button
          variant="outline"
          size="icon"
          disabled={(page + 1) * 10 >= rows.length}
          onClick={() => setPage((p) => p + 1)}
          aria-label="Next"
        >
          <ChevronRight size={16} />
        </Button>
      </div>
    </article>
  );
}
export function BorrowerProfile({
  state,
  borrower,
  onLoan,
  onPay,
  onAccount,
}: {
  state: State;
  borrower: Borrower;
  onLoan: () => void;
  onPay: (id: string) => void;
  onAccount: (id: string) => void;
}) {
  const loans = loanDetails(state).filter((l) => l.borrower_id === borrower.id);
  const active = loans.filter((l) => l.outstanding > 0);
  const payments = state.payments.filter((p) =>
    loans.some((l) => l.id === p.loan_id),
  );
  return (
    <>
      <div className="profile-block">
        <div className="avatar profile-avatar">
          {borrower.first_name[0]}
          {borrower.last_name[0]}
        </div>
        <div>
          <h2>{nameOf(borrower)}</h2>
          <p>
            {borrower.ref} · {borrower.mobile}
          </p>
          <Badge value={borrower.archived ? "Archived" : "Active"} />
        </div>
        <Button onClick={onLoan} disabled={borrower.archived}>
          <Plus size={16} /> New loan
        </Button>
      </div>
      <div className="preview-box">
        {[
          [
            "Total borrowed",
            peso(
              sum(
                loans.filter((l) => !l.cancelled),
                (l) => l.principal,
              ),
            ),
          ],
          ["Total loans", loans.length],
          ["Active loans", active.length],
          ["Fully paid", loans.filter((l) => l.status === "Fully Paid").length],
          ["Total paid", peso(sum(loans, (l) => l.paid))],
          [
            "Outstanding principal",
            peso(sum(loans, (l) => l.outstandingPrincipal)),
          ],
          [
            "Unpaid interest",
            peso(sum(loans, (l) => l.outstanding - l.outstandingPrincipal)),
          ],
          ["Outstanding balance", peso(sum(loans, (l) => l.outstanding))],
          [
            "Next due date",
            dateLabel(active.map((l) => l.nextDue || "9999").sort()[0]),
          ],
          [
            "Overdue installments",
            sum(
              active,
              (l) => l.installments.filter((s) => s.daysOverdue).length,
            ),
          ],
        ].map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <h3>Personal information</h3>
      <p className="muted">
        {borrower.email || "No email"} · {borrower.address || "No address"} ·{" "}
        {borrower.method}
      </p>
      <p>{borrower.notes}</p>
      <h3>Loan history</h3>
      <LoanTable
        state={state}
        rows={loans}
        onAccount={onAccount}
        onPay={onPay}
      />
      <h3>Payment history</h3>
      {payments.length ? (
        <Table headers={["Payment", "Date", "Amount", "Status"]}>
          {payments.map((p) => (
            <tr key={p.id}>
              <td>{p.ref}</td>
              <td>{dateLabel(p.date, true)}</td>
              <td>{peso(p.amount)}</td>
              <td>
                <Badge value={p.reversed ? "Reversed" : "Fully Paid"} />
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty />
      )}
      <h3>Collection notes</h3>
      {state.notes
        .filter((n) => n.borrower_id === borrower.id)
        .map((n) => (
          <div className="note" key={n.id}>
            <strong>{n.type}</strong>
            <small>{dateLabel(n.date, true)}</small>
            <p>{n.notes}</p>
          </div>
        ))}
    </>
  );
}
function LoanTable({
  state,
  rows,
  onAccount,
  onPay,
}: {
  state: State;
  rows: ReturnType<typeof loanDetails>;
  onAccount: (id: string) => void;
  onPay: (id: string) => void;
}) {
  return rows.length ? (
    <Table
      headers={[
        "Loan ID / Borrower",
        "Release date",
        "Principal",
        "Term",
        "Outstanding",
        "Next due",
        "Status",
        "Actions",
      ]}
    >
      {rows.map((l) => (
        <tr key={l.id}>
          <td>
            <button className="table-link" onClick={() => onAccount(l.id)}>
              {l.ref}
            </button>
            <small>
              {nameOf(state.borrowers.find((b) => b.id === l.borrower_id))}
            </small>
          </td>
          <td>{dateLabel(l.release_date, true)}</td>
          <td>{peso(l.principal)}</td>
          <td>
            {l.weeks} wk · {l.rate_bps / 100}%
          </td>
          <td className="strong">{peso(l.outstanding)}</td>
          <td>{dateLabel(l.nextDue, true)}</td>
          <td>
            <Badge value={l.status} />
          </td>
          <td>
            {l.outstanding > 0 ? (
              <Button variant="outline" size="sm" onClick={() => onPay(l.id)}>
                Record payment
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onAccount(l.id)}>
                View
              </Button>
            )}
          </td>
        </tr>
      ))}
    </Table>
  ) : (
    <Empty />
  );
}
export function Loans({
  state,
  onAdd,
  onAccount,
  onPay,
}: {
  state: State;
  onAdd: () => void;
  onAccount: (id: string) => void;
  onPay: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const rows = loanDetails(state).filter(
    (l) =>
      (filter === "All" || l.status === filter) &&
      `${l.ref} ${nameOf(state.borrowers.find((b) => b.id === l.borrower_id))}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <article className="panel">
      <PageToolbar>
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search loan or borrower"
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          {["All", "Active", "Overdue", "Fully Paid", "Cancelled"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <Button onClick={onAdd}>
          <Plus size={16} /> New loan
        </Button>
      </PageToolbar>
      <LoanTable
        state={state}
        rows={rows}
        onAccount={onAccount}
        onPay={onPay}
      />
    </article>
  );
}
export function LoanProfile({
  state,
  id,
  onPay,
  onReverse,
  onReceipt,
  onCopy,
  onNote,
}: {
  state: State;
  id: string;
  onPay: (id: string) => void;
  onReverse: Reversal;
  onReceipt: (p: Payment) => void;
  onCopy: (s: InstallmentDetail) => void;
  onNote: (s: InstallmentDetail) => void;
}) {
  const l = loanDetails(state).find((l) => l.id === id);
  if (!l) return <Empty />;
  return (
    <>
      <div className="profile-block">
        <div>
          <h2>{l.ref}</h2>
          <p>
            {nameOf(state.borrowers.find((b) => b.id === l.borrower_id))} ·
            Released {dateLabel(l.release_date)}
          </p>
          <Badge value={l.status} />
        </div>
        {l.outstanding > 0 && (
          <Button onClick={() => onPay(l.id)}>Record payment</Button>
        )}
        {!l.cancelled &&
          !state.payments.some((p) => p.loan_id === id && !p.reversed) && (
            <Button variant="danger" onClick={() => onReverse("loan", id)}>
              Cancel loan
            </Button>
          )}
      </div>
      <div className="preview-box">
        {[
          ["Principal", l.principal],
          ["Contracted interest", l.interest],
          ["Total payable", l.principal + l.interest],
          ["Total paid", l.paid],
          ["Outstanding principal", l.outstandingPrincipal],
          ["Remaining balance", l.outstanding],
          ["Overdue", l.overdue],
        ].map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <strong>{peso(Number(v))}</strong>
          </div>
        ))}
      </div>
      <h3>Repayment schedule</h3>
      <DueTable
        state={state}
        rows={l.installments}
        schedule
        onPay={onPay}
        onAccount={() => {}}
        onCopy={onCopy}
        onNote={onNote}
      />
      <h3>Payment history</h3>
      <PaymentTable
        state={state}
        rows={state.payments.filter((p) => p.loan_id === id)}
        onReceipt={onReceipt}
        onReverse={onReverse}
      />
    </>
  );
}
function PaymentTable({
  state,
  rows,
  onReceipt,
  onReverse,
}: {
  state: State;
  rows: Payment[];
  onReceipt: (p: Payment) => void;
  onReverse: Reversal;
}) {
  return rows.length ? (
    <Table
      headers={[
        "Payment ID / Borrower",
        "Date",
        "Amount",
        "Principal",
        "Interest",
        "Method",
        "Status",
        "Actions",
      ]}
    >
      {rows.map((p) => {
        const l = state.loans.find((l) => l.id === p.loan_id);
        const a = state.allocations.filter((a) => a.payment_id === p.id);
        return (
          <tr key={p.id}>
            <td>
              <button className="table-link" onClick={() => onReceipt(p)}>
                {p.ref}
              </button>
              <small>
                {nameOf(state.borrowers.find((b) => b.id === l?.borrower_id))}
              </small>
            </td>
            <td>{dateLabel(p.date, true)}</td>
            <td className="strong">{peso(p.amount)}</td>
            <td>{peso(sum(a, (x) => x.principal))}</td>
            <td>{peso(sum(a, (x) => x.interest))}</td>
            <td>{p.method}</td>
            <td>
              <Badge value={p.reversed ? "Reversed" : "Received"} />
            </td>
            <td>
              <div className="row-actions">
                <Button variant="ghost" size="sm" onClick={() => onReceipt(p)}>
                  Receipt
                </Button>
                {!p.reversed && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onReverse("payment", p.id)}
                  >
                    Reverse
                  </Button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </Table>
  ) : (
    <Empty />
  );
}
export function Collections({
  state,
  onAdd,
  onReceipt,
  onReverse,
}: {
  state: State;
  onAdd: () => void;
  onReceipt: (p: Payment) => void;
  onReverse: Reversal;
}) {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const rows = state.payments
    .filter(
      (p) =>
        (!from || p.date >= from) &&
        (!to || p.date <= to) &&
        `${p.ref} ${nameOf(state.borrowers.find((b) => b.id === state.loans.find((l) => l.id === p.loan_id)?.borrower_id))}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const valid = rows.filter((p) => !p.reversed);
  const a = state.allocations.filter((a) =>
    valid.some((p) => p.id === a.payment_id),
  );
  return (
    <>
      <div className="mini-metrics">
        <div className="mini-card">
          <span>Total payments</span>
          <strong>{peso(sum(valid, (p) => p.amount))}</strong>
        </div>
        <div className="mini-card">
          <span>Principal recovered</span>
          <strong>{peso(sum(a, (x) => x.principal))}</strong>
        </div>
        <div className="mini-card">
          <span>Interest collected</span>
          <strong>{peso(sum(a, (x) => x.interest))}</strong>
        </div>
      </div>
      <article className="panel">
        <PageToolbar>
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Search payments"
          />
          <input
            aria-label="From date"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            aria-label="To date"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <Button onClick={onAdd}>
            <Plus size={16} /> Record payment
          </Button>
        </PageToolbar>
        <PaymentTable
          state={state}
          rows={rows}
          onReceipt={onReceipt}
          onReverse={onReverse}
        />
      </article>
    </>
  );
}
export function PaymentCalendar({
  state,
  today,
  onPay,
  onAccount,
  onCopy,
}: {
  state: State;
  today: string;
  onPay: (id: string) => void;
  onAccount: (id: string) => void;
  onCopy: (s: InstallmentDetail) => void;
}) {
  const [view, setView] = useState("Monthly");
  const [selected, setSelected] = useState(today);
  const [anchor, setAnchor] = useState(today);
  const items = installmentDetails(state, today);
  const monthStart = anchor.slice(0, 7) + "-01";
  const start =
    view === "Monthly"
      ? weekStart(monthStart)
      : view === "Weekly"
        ? weekStart(anchor)
        : anchor;
  const count = view === "Monthly" ? 42 : view === "Weekly" ? 7 : 1;
  const days = Array.from({ length: count }, (_, i) => addDays(start, i));
  const shift = (n: number) => {
    if (view === "Monthly") {
      const d = new Date(`${monthStart}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + n);
      setAnchor(d.toISOString().slice(0, 10));
    } else setAnchor(addDays(anchor, n * (view === "Weekly" ? 7 : 1)));
  };
  return (
    <>
      <article className="panel calendar-panel">
        <PageToolbar>
          <Button
            variant="outline"
            size="icon"
            onClick={() => shift(-1)}
            aria-label="Previous period"
          >
            <ChevronLeft />
          </Button>
          <h2>
            {view === "Monthly"
              ? new Date(`${monthStart}T00:00:00Z`).toLocaleDateString(
                  "en-US",
                  { month: "long", year: "numeric", timeZone: "UTC" },
                )
              : dateLabel(anchor)}
          </h2>
          <Button
            variant="outline"
            size="icon"
            onClick={() => shift(1)}
            aria-label="Next period"
          >
            <ChevronRight />
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setAnchor(today);
              setSelected(today);
            }}
          >
            Today
          </Button>
          <select value={view} onChange={(e) => setView(e.target.value)}>
            {["Monthly", "Weekly", "Daily"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </PageToolbar>
        <div className="calendar-scroll">
          <div
            className={`calendar-grid ${view === "Daily" ? "calendar-single" : ""}`}
          >
            {view !== "Daily" &&
              ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => (
                <div className="calendar-dayname" key={x}>
                  {x}
                </div>
              ))}
            {days.map((d) => {
              const rows = items.filter((s) => s.due_date === d);
              const actual = sum(
                state.payments.filter((p) => !p.reversed && p.date === d),
                (p) => p.amount,
              );
              return (
                <button
                  key={d}
                  className={`calendar-cell ${selected === d ? "selected" : ""} ${d === today ? "calendar-today" : ""} ${view === "Monthly" && !d.startsWith(anchor.slice(0, 7)) ? "calendar-muted" : ""}`}
                  onClick={() => setSelected(d)}
                >
                  <strong>{Number(d.slice(8))}</strong>
                  {rows.length > 0 && (
                    <>
                      <span
                        className={`calendar-tag ${rows.some((s) => s.daysOverdue) ? "red-text" : rows.every((s) => !s.remaining) ? "green-text" : d === today ? "calendar-due" : "calendar-upcoming"}`}
                      >
                        {rows.length} scheduled
                      </span>
                      <span>Expected {peso(sum(rows, (s) => s.total))}</span>
                      <small>
                        Remaining {peso(sum(rows, (s) => s.remaining))}
                      </small>
                    </>
                  )}
                  {actual > 0 && <small>Received {peso(actual)}</small>}
                </button>
              );
            })}
          </div>
        </div>
      </article>
      <article className="panel">
        <div className="panel-head">
          <div>
            <h2>{dateLabel(selected)}</h2>
            <p>Scheduled payments</p>
          </div>
        </div>
        <DueTable
          state={state}
          rows={items.filter((s) => s.due_date === selected)}
          onPay={onPay}
          onAccount={onAccount}
          onCopy={onCopy}
        />
      </article>
    </>
  );
}
export function Overdue({
  state,
  today,
  onPay,
  onAccount,
  onCopy,
  onNote,
}: {
  state: State;
  today: string;
  onPay: (id: string) => void;
  onAccount: (id: string) => void;
  onCopy: (s: InstallmentDetail) => void;
  onNote: (s: InstallmentDetail) => void;
}) {
  const [filter, setFilter] = useState("All");
  const buckets = [
    ["1–7 days", 1, 7],
    ["8–14 days", 8, 14],
    ["15–30 days", 15, 30],
    ["31–60 days", 31, 60],
    ["61–90 days", 61, 90],
    ["90+ days", 91, 99999],
  ] as const;
  const rows = installmentDetails(state, today)
    .filter((s) => s.daysOverdue > 0)
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
  const chosen = buckets.find((b) => b[0] === filter);
  return (
    <>
      <div className="mini-metrics aging-grid">
        {buckets.map(([k, a, b]) => (
          <button
            className={`mini-card aging-card ${filter === k ? "selected" : ""}`}
            key={k}
            onClick={() => setFilter(filter === k ? "All" : k)}
          >
            <span>{k}</span>
            <strong>
              {peso(
                sum(
                  rows.filter((r) => r.daysOverdue >= a && r.daysOverdue <= b),
                  (r) => r.remaining,
                ),
              )}
            </strong>
            <small>
              {
                rows.filter((r) => r.daysOverdue >= a && r.daysOverdue <= b)
                  .length
              }{" "}
              installments
            </small>
          </button>
        ))}
      </div>
      <article className="panel">
        <div className="panel-head">
          <h2>Overdue installments</h2>
          <div>
            <strong className="red-text">
              {peso(sum(rows, (s) => s.remaining))}
            </strong>{" "}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilter("All")}
            >
              All aging groups
            </Button>
          </div>
        </div>
        <DueTable
          state={state}
          rows={
            chosen
              ? rows.filter(
                  (r) =>
                    r.daysOverdue >= chosen[1] && r.daysOverdue <= chosen[2],
                )
              : rows
          }
          onPay={onPay}
          onAccount={onAccount}
          onCopy={onCopy}
          onNote={onNote}
          overdue
        />
      </article>
    </>
  );
}
export function CapitalPage({
  state,
  onAdd,
  onReverse,
}: {
  state: State;
  onAdd: () => void;
  onReverse: Reversal;
}) {
  const s = summary(state, rangeFor("All Time"));
  return (
    <>
      <div className="mini-metrics">
        <div className="mini-card">
          <span>Available cash</span>
          <strong>{peso(cash(state))}</strong>
        </div>
        <div className="mini-card">
          <span>Principal currently lent</span>
          <strong>{peso(s.outstandingPrincipal)}</strong>
        </div>
        <div className="mini-card">
          <span>Capital recovered</span>
          <strong>{peso(s.principal)}</strong>
        </div>
        <div className="mini-card">
          <span>Total capital invested</span>
          <strong>{peso(s.capital)}</strong>
        </div>
      </div>
      <article className="panel">
        <div className="panel-head">
          <h2>Cash movement ledger</h2>
          <Button onClick={onAdd}>
            <Plus size={16} /> Capital transaction
          </Button>
        </div>
        <Table
          headers={[
            "Date",
            "Transaction",
            "Cash in",
            "Cash out",
            "Running balance",
            "Actions",
          ]}
        >
          {ledger(state).map((r) => (
            <tr key={r.id}>
              <td>{dateLabel(r.date, true)}</td>
              <td>{r.description}</td>
              <td className="green-text">
                {r.delta > 0 ? peso(r.delta) : "—"}
              </td>
              <td>{r.delta < 0 ? peso(-r.delta) : "—"}</td>
              <td className="strong">{peso(r.balance)}</td>
              <td>
                {r.kind === "capital" && !r.corrected && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onReverse("capital", r.id)}
                  >
                    Reverse
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
        {state.capital.some((c) => c.reversed) && (
          <div className="panel-head">
            <p>Reversed capital transactions remain in the audit records.</p>
          </div>
        )}
      </article>
    </>
  );
}
export function Expenses({
  state,
  today,
  onAdd,
  onReverse,
}: {
  state: State;
  today: string;
  onAdd: () => void;
  onReverse: Reversal;
}) {
  const valid = state.expenses.filter((e) => !e.reversed);
  const categories = [...new Set(valid.map((e) => e.category))];
  return (
    <>
      <div className="mini-metrics">
        {["Today", "This Week", "This Month"].map((p) => (
          <div className="mini-card" key={p}>
            <span>Expenses {p.toLowerCase()}</span>
            <strong>
              {peso(
                sum(
                  valid.filter((e) => inRange(e.date, rangeFor(p, today))),
                  (e) => e.amount,
                ),
              )}
            </strong>
          </div>
        ))}
      </div>
      <div className="panel">
        <div className="panel-head">
          <h2>Expense transactions</h2>
          <Button onClick={onAdd}>
            <Plus size={16} /> Record expense
          </Button>
        </div>
        {state.expenses.length ? (
          <Table
            headers={[
              "Date",
              "Category / Description",
              "Amount",
              "Method",
              "Status",
              "Actions",
            ]}
          >
            {state.expenses.map((e) => (
              <tr key={e.id}>
                <td>{dateLabel(e.date, true)}</td>
                <td>
                  {e.category}
                  <small>{e.description}</small>
                </td>
                <td className="strong">{peso(e.amount)}</td>
                <td>{e.method}</td>
                <td>
                  <Badge value={e.reversed ? "Reversed" : "Posted"} />
                </td>
                <td>
                  {!e.reversed && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onReverse("expense", e.id)}
                    >
                      Reverse
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty />
        )}
      </div>
      <div className="panel">
        <div className="panel-head">
          <h2>Expenses by category</h2>
        </div>
        {categories.map((c) => (
          <div className="weekly-row category-row" key={c}>
            <span>{c}</span>
            <strong>
              {peso(
                sum(
                  valid.filter((e) => e.category === c),
                  (e) => e.amount,
                ),
              )}
            </strong>
          </div>
        ))}
      </div>
    </>
  );
}
const reportTypes = [
  "Borrower Master List",
  "Loan Release Report",
  "Daily Collections Report",
  "Weekly Collections Report",
  "Monthly Collections Report",
  "Outstanding Receivables Report",
  "Overdue Aging Report",
  "Interest Income Report",
  "Expense Report",
  "Capital Movement Report",
  "Cash Flow Report",
  "Income and Expense Summary",
];
export function Reports({
  state,
  today,
  range,
}: {
  state: State;
  today: string;
  range: [string, string];
}) {
  const [type, setType] = useState(reportTypes[0]);
  const s = summary(state, range, today);
  const loans = loanDetails(state, today);
  const payments = state.payments.filter(
    (p) => !p.reversed && inRange(p.date, range),
  );
  let headers: string[] = [];
  let rows: (string | number)[][] = [];
  const name = (id: string) => nameOf(state.borrowers.find((b) => b.id === id));
  const amount = (n: number) => n / 100;
  if (type === "Borrower Master List") {
    headers = [
      "Borrower ID",
      "Name",
      "Mobile",
      "Email",
      "Status",
      "Date added",
    ];
    rows = state.borrowers
      .filter((b) => inRange(b.created_at.slice(0, 10), range))
      .map((b) => [
        b.ref,
        nameOf(b),
        b.mobile,
        b.email,
        b.archived ? "Archived" : "Active",
        b.created_at.slice(0, 10),
      ]);
  } else if (type === "Loan Release Report") {
    headers = [
      "Loan",
      "Borrower",
      "Release date",
      "Principal (PHP)",
      "Contracted interest (PHP)",
      "Weeks",
    ];
    rows = loans
      .filter((l) => !l.cancelled && inRange(l.release_date, range))
      .map((l) => [
        l.ref,
        name(l.borrower_id),
        l.release_date,
        amount(l.principal),
        amount(l.interest),
        l.weeks,
      ]);
  } else if (type.includes("Collections")) {
    const period = (date: string) =>
      type.startsWith("Daily")
        ? date
        : type.startsWith("Weekly")
          ? weekStart(date)
          : date.slice(0, 7);
    const groups = new Map<string, Payment[]>();
    for (const p of payments) {
      const key = period(p.date);
      groups.set(key, [...(groups.get(key) || []), p]);
    }
    headers = [
      type.startsWith("Weekly")
        ? "Week starting (Monday)"
        : type.startsWith("Monthly")
          ? "Month"
          : "Date",
      "Payments",
      "Total collected (PHP)",
      "Principal recovered (PHP)",
      "Interest collected (PHP)",
    ];
    rows = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, group]) => {
        const ids = new Set(group.map((p) => p.id));
        const allocations = state.allocations.filter((a) =>
          ids.has(a.payment_id),
        );
        return [
          date,
          group.length,
          amount(sum(group, (p) => p.amount)),
          amount(sum(allocations, (a) => a.principal)),
          amount(sum(allocations, (a) => a.interest)),
        ];
      });
  } else if (type === "Interest Income Report") {
    headers = [
      "Payment",
      "Date",
      "Loan",
      "Borrower",
      "Amount (PHP)",
      "Principal (PHP)",
      "Interest (PHP)",
    ];
    rows = payments.map((p) => {
      const a = state.allocations.filter((a) => a.payment_id === p.id);
      const l = loans.find((l) => l.id === p.loan_id)!;
      return [
        p.ref,
        p.date,
        l.ref,
        name(l.borrower_id),
        amount(p.amount),
        amount(sum(a, (x) => x.principal)),
        amount(sum(a, (x) => x.interest)),
      ];
    });
  } else if (type === "Outstanding Receivables Report") {
    headers = [
      "Loan",
      "Borrower",
      "Principal remaining (PHP)",
      "Interest remaining (PHP)",
      "Total (PHP)",
      "Next due",
      "Status",
    ];
    rows = loans
      .filter((l) => l.outstanding)
      .map((l) => [
        l.ref,
        name(l.borrower_id),
        amount(l.outstandingPrincipal),
        amount(l.outstanding - l.outstandingPrincipal),
        amount(l.outstanding),
        l.nextDue || "",
        l.status,
      ]);
  } else if (type === "Overdue Aging Report") {
    headers = [
      "Loan",
      "Borrower",
      "Due date",
      "Overdue days",
      "Aging",
      "Remaining (PHP)",
    ];
    rows = installmentDetails(state, today)
      .filter((x) => x.daysOverdue)
      .map((x) => {
        const l = loans.find((l) => l.id === x.loan_id)!;
        const d = x.daysOverdue;
        return [
          l.ref,
          name(l.borrower_id),
          x.due_date,
          d,
          d <= 7
            ? "1–7"
            : d <= 14
              ? "8–14"
              : d <= 30
                ? "15–30"
                : d <= 60
                  ? "31–60"
                  : d <= 90
                    ? "61–90"
                    : "90+",
          amount(x.remaining),
        ];
      });
  } else if (type === "Expense Report") {
    headers = ["Date", "Category", "Description", "Amount (PHP)", "Method"];
    rows = state.expenses
      .filter((x) => !x.reversed && inRange(x.date, range))
      .map((x) => [
        x.date,
        x.category,
        x.description,
        amount(x.amount),
        x.method,
      ]);
  } else if (
    type === "Capital Movement Report" ||
    type === "Cash Flow Report"
  ) {
    headers = [
      "Date",
      "Description",
      "Cash in (PHP)",
      "Cash out (PHP)",
      "Running balance (PHP)",
    ];
    rows = ledger(state)
      .filter((x) => inRange(x.date, range))
      .map((x) => [
        x.date,
        x.description,
        amount(Math.max(0, x.delta)),
        amount(-Math.min(0, x.delta)),
        amount(x.balance),
      ]);
  } else {
    headers = ["Metric", "Amount (PHP)"];
    rows = [
      ["Gross interest income", amount(s.interest)],
      ["Expenses", amount(s.expense)],
      [
        "Cash-based operating result before taxes and unrecorded losses",
        amount(s.result),
      ],
      ["Principal recovered", amount(s.principal)],
      ["Total collections", amount(s.collections)],
    ];
  }
  const safeRows = rows.map((r) =>
    r.map((v) =>
      typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v,
    ),
  );
  const download = (format: "csv" | "xlsx") => {
    downloadReport(
      [headers, ...safeRows],
      `${type.toLowerCase().replaceAll(" ", "-")}`,
      format,
    );
  };
  return (
    <article className="panel">
      <PageToolbar>
        <Field label="Report type">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {reportTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Button variant="outline" onClick={() => download("xlsx")}>
          <Download size={16} /> Excel
        </Button>
        <Button variant="outline" onClick={() => download("csv")}>
          <Download size={16} /> CSV
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer size={16} /> PDF / Print
        </Button>
      </PageToolbar>
      <div className="print-area">
        <div className="panel-head">
          <div>
            <h2>{type}</h2>
            <p>
              {type.includes("Outstanding") || type.includes("Aging")
                ? "Current balances"
                : `${dateLabel(range[0], true)} – ${dateLabel(range[1], true)}`}
            </p>
          </div>
          <span>{rows.length} records</span>
        </div>
        {rows.length ? (
          <Table headers={headers}>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>
                    {typeof c === "number" && headers[j].includes("PHP")
                      ? peso(Math.round(c * 100))
                      : typeof c === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c)
                        ? dateLabel(c, true)
                        : c}
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        ) : (
          <Empty />
        )}
      </div>
    </article>
  );
}
