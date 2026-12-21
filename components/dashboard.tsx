"use client";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Landmark,
  TrendingUp,
  Users,
  AlertCircle,
  CalendarDays,
  ChevronDown,
  CalendarClock,
  ChartNoAxesCombined,
  Coins,
  ReceiptText,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { State, nameOf } from "@/lib/model";
import {
  installmentDetails,
  loanDetails,
  peso,
  sum,
  summary,
  InstallmentDetail,
} from "@/lib/finance";
import { addDays, dateLabel, inRange, weekStart } from "@/lib/dates";
import { Badge, Empty, Table } from "./ui/primitives";
import { Button } from "./ui/button";
export const chartColors = ["#16734e", "#76bd91", "#e4a44c", "#c8d2cf"];
const compact = (n: number) =>
  n >= 1000000
    ? `₱${(n / 100000).toFixed(0)}k`
    : `₱${Math.round(n / 100).toLocaleString()}`;
export function DueTable({
  state,
  rows,
  onPay,
  onAccount,
  onCopy,
  overdue = false,
  onNote,
  schedule = false,
}: {
  state: State;
  rows: InstallmentDetail[];
  onPay: (id: string) => void;
  onAccount: (id: string) => void;
  onCopy?: (row: InstallmentDetail) => void;
  overdue?: boolean;
  onNote?: (row: InstallmentDetail) => void;
  schedule?: boolean;
}) {
  return rows.length ? (
    <Table
      headers={[
        schedule ? "Week" : "Borrower / Loan",
        "Due date",
        ...(schedule ? ["Principal due", "Interest due"] : []),
        "Scheduled",
        "Paid",
        "Remaining",
        ...(overdue
          ? [
              "Days overdue",
              "Last payment",
              "Last follow-up",
              "Collection notes",
            ]
          : ["Days overdue", "Status"]),
        "Actions",
      ]}
    >
      {rows.map((s) => {
        const l = state.loans.find((x) => x.id === s.loan_id)!;
        const b = state.borrowers.find((x) => x.id === l.borrower_id);
        const latest = state.notes
          .filter((n) => n.loan_id === l.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        const payment = state.payments
          .filter((p) => p.loan_id === l.id && !p.reversed)
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        return (
          <tr key={s.id}>
            <td>
              {schedule ? (
                s.week
              ) : (
                <>
                  <button
                    className="table-link"
                    onClick={() => onAccount(l.id)}
                  >
                    {nameOf(b)}
                  </button>
                  <small>{l.ref}</small>
                </>
              )}
            </td>
            <td>{dateLabel(s.due_date, true)}</td>
            {schedule && (
              <>
                <td>{peso(s.principal)}</td>
                <td>{peso(s.interest)}</td>
              </>
            )}
            <td>{peso(s.total)}</td>
            <td>{peso(s.paid)}</td>
            <td className="amount strong">{peso(s.remaining)}</td>
            {overdue ? (
              <>
                <td>
                  <span className="red-text">{s.daysOverdue} days</span>
                  <small>{s.progress}</small>
                </td>
                <td>{dateLabel(payment?.date, true)}</td>
                <td>{dateLabel(latest?.date, true)}</td>
                <td>
                  {latest?.notes || "—"}
                  {latest?.promised_date && (
                    <small>
                      Promised {dateLabel(latest.promised_date, true)}
                    </small>
                  )}
                </td>
              </>
            ) : (
              <>
                <td>
                  {s.daysOverdue > 0 ? (
                    <span className="red-text">{s.daysOverdue} days</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <Badge value={s.progress} />
                  {s.remaining > 0 && <Badge value={s.timing} />}
                </td>
              </>
            )}
            <td>
              <div className="row-actions">
                {s.remaining > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onPay(l.id)}
                  >
                    Record payment
                  </Button>
                )}
                {onCopy && s.remaining > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => onCopy(s)}>
                    Copy reminder
                  </Button>
                )}
                {onNote && (
                  <Button size="sm" variant="ghost" onClick={() => onNote(s)}>
                    Follow up
                  </Button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </Table>
  ) : (
    <Empty message="No installments found." />
  );
}
export function Dashboard({
  state,
  today,
  range,
  onPay,
  onAccount,
  onCopy,
  onNavigate,
}: {
  state: State;
  today: string;
  range: [string, string];
  onPay: (id: string) => void;
  onAccount: (id: string) => void;
  onCopy: (s: InstallmentDetail) => void;
  onNavigate: (page: string) => void;
}) {
  const s = summary(state, range, today);
  const installments = installmentDetails(state, today);
  const loans = loanDetails(state, today);
  const todayRows = installments
    .filter((i) => i.remaining && i.due_date <= today)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const week = weekStart(today);
  const weekData = Array.from({ length: 6 }, (_, i) => {
    const from = addDays(week, (i - 5) * 7);
    const to = addDays(from, 6);
    return {
      week: dateLabel(from, true).replace(/, \d{4}/, ""),
      Expected: sum(
        installments.filter((x) => inRange(x.due_date, [from, to])),
        (x) => x.total,
      ),
      Actual: sum(
        state.payments.filter(
          (p) => !p.reversed && inRange(p.date, [from, to]),
        ),
        (p) => p.amount,
      ),
    };
  });
  const monthData = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + i - 5);
    const month = d.toISOString().slice(0, 7);
    const payments = state.payments.filter(
      (p) => !p.reversed && p.date.startsWith(month),
    );
    return {
      month: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      Interest: sum(
        state.allocations.filter((a) =>
          payments.some((p) => p.id === a.payment_id),
        ),
        (a) => a.interest,
      ),
    };
  });
  const status = ["Active", "Overdue", "Fully Paid", "Cancelled"].map(
    (name) => ({ name, value: loans.filter((l) => l.status === name).length }),
  );
  const trend = weekData.map((w, i) => {
    const asof = addDays(week, (i - 5) * 7 + 6);
    let balance = 0;
    for (const l of state.loans.filter(
      (l) => !l.cancelled && l.release_date <= asof,
    )) {
      balance +=
        sum(
          installments.filter((x) => x.loan_id === l.id),
          (x) => x.total,
        ) -
        sum(
          state.payments.filter(
            (p) => p.loan_id === l.id && !p.reversed && p.date <= asof,
          ),
          (p) => p.amount,
        );
    }
    return { week: w.week, Balance: balance };
  });
  const metrics = [
    {
      label: "Available cash",
      value: s.cash,
      icon: Wallet,
      helper: "Ready to lend",
      theme: "hero",
    },
    {
      label: "Outstanding principal",
      value: s.outstandingPrincipal,
      icon: Landmark,
      helper: "Capital currently lent out",
      theme: "",
    },
    {
      label: "Interest collected",
      value: s.interest,
      icon: TrendingUp,
      helper: "Selected reporting period",
      theme: "",
    },
    {
      label: "Total overdue",
      value: s.overdue,
      icon: AlertCircle,
      helper: `${s.overdueLoans} overdue loans`,
      theme: "warning",
    },
  ];
  const second = [
    ["Capital invested", s.capital],
    ["Total loans released", s.released],
    ["Outstanding receivables", s.receivables],
    ["Total collections", s.collections],
    ["Principal recovered", s.principal],
    ["Remaining contracted interest", s.remainingInterest],
    ["Total expenses", s.expense],
    ["Interest less expenses", s.result],
  ] as const;
  const op = [
    ["Total borrowers", s.borrowers],
    ["Active borrowers", s.activeBorrowers],
    ["Active loans", s.activeLoans],
    ["Fully paid loans", s.paidLoans],
    ["Overdue loans", s.overdueLoans],
    ["Payments due today", s.dueToday],
    ["Due tomorrow", s.dueTomorrow],
    ["Due this week", s.dueWeek],
  ];
  return (
    <>
      <div className="section-label">
        FINANCIAL OVERVIEW <span>Current positions &amp; period activity</span>
      </div>
      <div className="metric-grid">
        {metrics.map((m) => (
          <article key={m.label} className={`metric ${m.theme}`}>
            <div className="metric-top">
              <span>{m.label}</span>
              <div className="metric-icon">
                <m.icon size={19} />
              </div>
            </div>
            <div className="metric-value">{peso(m.value)}</div>
            <div className="metric-helper">
              {m.theme === "hero" ? (
                <ArrowUpRight size={14} />
              ) : m.theme === "warning" ? (
                <AlertCircle size={13} />
              ) : (
                <span className="mini-dot" />
              )}
              {m.helper}
            </div>
          </article>
        ))}
      </div>
      <div className="mini-metrics">
        {second.slice(0, 4).map(([label, value]) => (
          <div className="mini-card" key={label}>
            <span>{label}</span>
            <strong>{peso(value)}</strong>
          </div>
        ))}
      </div>
      <details className="more-metrics">
        <summary>
          <span>View more financial metrics</span>
          <ChevronDown size={16} />
        </summary>
        <div className="mini-metrics">
          {second.slice(4).map(([label, value]) => (
            <div className="mini-card" key={label}>
              <span>{label}</span>
              <strong>{peso(value)}</strong>
            </div>
          ))}
        </div>
        <p className="muted small">
          Interest less expenses is a simplified cash-based operating result
          before taxes and unrecorded losses.
        </p>
      </details>
      <div className="chart-grid">
        <article className="panel chart-panel">
          <div className="panel-head">
            <div>
              <h2>Collection performance</h2>
              <p>Weekly expected vs. actual collections</p>
            </div>
            <span className="chart-period">
              <CalendarDays size={14} /> Last 6 weeks
            </span>
          </div>
          <div className="chart-height">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekData}
                margin={{ left: -8, right: 4, top: 10, bottom: 0 }}
                barGap={4}
              >
                <CartesianGrid
                  strokeDasharray="3 4"
                  vertical={false}
                  stroke="#e8eeea"
                />
                <XAxis
                  dataKey="week"
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                />
                <YAxis
                  tickFormatter={compact}
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                />
                <Tooltip formatter={(value) => peso(Number(value))} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="Expected"
                  fill="#c6dfd0"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={29}
                />
                <Bar
                  dataKey="Actual"
                  fill="#16734e"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={29}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="panel collection-card">
          <div className="panel-head">
            <div>
              <h2>This week’s collections</h2>
              <p>Monday – Sunday</p>
            </div>
            <CalendarClock size={19} className="green-text" />
          </div>
          <div className="ring-wrap">
            <div
              className="ring"
              style={{
                background: `conic-gradient(#16734e ${Math.min(100, s.weeklyExpected ? (s.weeklyActual / s.weeklyExpected) * 100 : 0)}%,#e9efec 0)`,
              }}
            >
              <div>
                <strong>
                  {s.weeklyExpected
                    ? Math.round((s.weeklyActual / s.weeklyExpected) * 100)
                    : 0}
                  %
                </strong>
                <span>Cash vs. schedule</span>
              </div>
            </div>
          </div>
          <div className="weekly-row">
            <span>
              <i className="mini-dot" /> Expected
            </span>
            <strong>{peso(s.weeklyExpected)}</strong>
          </div>
          <div className="weekly-row">
            <span>
              <i className="mini-dot green" /> Collected
            </span>
            <strong>{peso(s.weeklyActual)}</strong>
          </div>
          <div className="weekly-row efficiency">
            <span>Period collection efficiency</span>
            <strong>{s.efficiency.toFixed(1)}%</strong>
          </div>
          <small className="muted">
            {peso(s.settled)} allocated to {peso(s.expected)} scheduled in
            selected period.
          </small>
        </article>
      </div>
      <article className="panel due-panel">
        <div className="panel-head">
          <div>
            <h2>
              <span className="title-icon">
                <CalendarClock size={18} />
              </span>{" "}
              Today&rsquo;s collections due
            </h2>
            <p>Overdue and scheduled payments requiring attention</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigate("Overdue Accounts")}
          >
            View overdue <ArrowUpRight size={14} />
          </Button>
        </div>
        <DueTable
          state={state}
          rows={todayRows}
          onPay={onPay}
          onAccount={onAccount}
          onCopy={onCopy}
        />
      </article>
      <div className="section-label">BUSINESS ACTIVITY</div>
      <div className="operational-grid">
        {op.map(([label, n]) => (
          <div className="mini-card" key={label}>
            <span>{label}</span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <div className="chart-grid lower-charts">
        <article className="panel chart-panel">
          <div className="panel-head">
            <h2>
              <ChartNoAxesCombined size={18} /> Monthly interest income
            </h2>
          </div>
          <div className="chart-height">
            <ResponsiveContainer>
              <AreaChart data={monthData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#e5ece7"
                />
                <YAxis tickFormatter={compact} fontSize={11} axisLine={false} />
                <XAxis dataKey="month" fontSize={11} axisLine={false} />
                <Tooltip formatter={(v) => peso(Number(v))} />
                <Area dataKey="Interest" fill="#d9ebdf" stroke="#16734e" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="panel chart-panel">
          <div className="panel-head">
            <h2>
              <Users size={18} /> Loan status
            </h2>
          </div>
          <div className="chart-height">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={status}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={78}
                >
                  {status.map((v, i) => (
                    <Cell key={v.name} fill={chartColors[i]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="panel chart-panel">
          <div className="panel-head">
            <h2>
              <Coins size={18} /> Principal vs. interest collected
            </h2>
          </div>
          <div className="chart-height">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={[
                    { name: "Principal", value: s.principal },
                    { name: "Interest", value: s.interest },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={78}
                >
                  <Cell fill="#16734e" />
                  <Cell fill="#e4a44c" />
                </Pie>
                <Tooltip formatter={(v) => peso(Number(v))} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="panel chart-panel">
          <div className="panel-head">
            <h2>
              <ReceiptText size={18} /> Outstanding balance trend
            </h2>
          </div>
          <div className="chart-height">
            <ResponsiveContainer>
              <AreaChart data={trend}>
                <CartesianGrid strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="week" fontSize={11} />
                <YAxis tickFormatter={compact} fontSize={11} />
                <Tooltip formatter={(v) => peso(Number(v))} />
                <Area dataKey="Balance" fill="#d9ebdf" stroke="#16734e" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>
      <div className="dashboard-footer">
        <ArrowDownLeft size={15} /> Current balances are all-time. Activity
        follows the selected reporting period.
      </div>
    </>
  );
}
