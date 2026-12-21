"use client";
import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CalendarDays,
  CalendarClock,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Coins,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  Wallet,
  X,
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { State, Command, Borrower, Payment, emptyState } from "@/lib/model";
import {
  execute,
  installmentDetails,
  InstallmentDetail,
  peso,
  sum,
} from "@/lib/finance";
import { addDays, dateLabel, manilaToday, rangeFor } from "@/lib/dates";
import { demoState } from "@/lib/demo";
import { browserClient, configured, testMode } from "@/lib/supabase";
import { Dashboard, DueTable } from "./dashboard";
import {
  Borrowers,
  BorrowerProfile,
  CapitalPage,
  Collections,
  Expenses,
  LoanProfile,
  Loans,
  Overdue,
  PaymentCalendar,
  Reports,
  Reversal,
} from "./pages";
import {
  BorrowerForm,
  CorrectionForm,
  LoanForm,
  NoteForm,
  PaymentForm,
  Receipt,
  SettingsForm,
  TransactionForm,
} from "./forms";
import { Button } from "./ui/button";
import { Field, Modal, ModalFeedback } from "./ui/primitives";
import Image from "next/image";
const nav = [
  ["Dashboard", LayoutDashboard],
  ["Borrowers", Users],
  ["Loans", HandCoins],
  ["Collections", ReceiptText],
  ["Payment Calendar", CalendarDays],
  ["Overdue Accounts", CalendarClock],
  ["Capital Management", Wallet],
  ["Expenses", Coins],
  ["Reports", ChartNoAxesCombined],
  ["Settings", SettingsIcon],
] as const;
type ModalType =
  | { kind: "borrower"; borrower?: Borrower; returnToLoan?: boolean }
  | { kind: "loan"; borrower?: string }
  | { kind: "payment"; loan?: string }
  | { kind: "capital" | "expense" }
  | { kind: "borrowerProfile"; borrower: Borrower }
  | { kind: "loanProfile"; id: string }
  | { kind: "receipt"; payment: Payment }
  | {
      kind: "reverse";
      entity: "payment" | "expense" | "capital" | "loan";
      id: string;
    }
  | { kind: "note"; row: InstallmentDetail }
  | { kind: "notifications" };
const labels: Record<string, string> = {
  Dashboard: "Here’s a snapshot of your lending business today.",
  Borrowers: "Manage borrower records and account histories.",
  Loans: "Release and monitor individual loans and repayment schedules.",
  Collections: "Record and track all payments received.",
  "Payment Calendar": "Plan collections around scheduled repayment dates.",
  "Overdue Accounts": "Track overdue balances and follow-up commitments.",
  "Capital Management": "Keep track of cash available for lending.",
  Expenses: "Record and monitor business expenses.",
  Reports: "Review financial activity and export your records.",
  Settings: "Configure your business, loan rules, and reminders.",
};
function Auth({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [mode, setMode] = useState<"login" | "forgot" | "reset">(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("reset")
      ? "reset"
      : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand-mark">
          <HandCoins size={25} />
        </div>
        <h1>
          {mode === "login"
            ? "Welcome to TALA"
            : mode === "forgot"
              ? "Reset your password"
              : "Set your new password"}
        </h1>
        <p>{testMode ? "Personal test workspace · Fictional records only" : "Private lending management · Administrator access"}</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage("");
            try {
              const supabase = browserClient();
              if (mode === "forgot") {
                const { error } = await supabase.auth.resetPasswordForEmail(
                  email,
                  { redirectTo: `${window.location.origin}/auth/callback` },
                );
                if (error) throw error;
                setMessage(
                  "If the account exists, a reset link has been sent.",
                );
              } else if (mode === "reset") {
                const { error } = await supabase.auth.updateUser({ password });
                if (error) throw error;
                window.history.replaceState({}, "", "/");
                onAuthenticated();
              } else {
                const { error } = await supabase.auth.signInWithPassword({
                  email,
                  password,
                });
                if (error) throw error;
                onAuthenticated();
              }
            } catch {
              setMessage(
                "Unable to complete your request. Please check your details and try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode !== "reset" && (
            <Field label="Email address">
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          )}
          {mode !== "forgot" && (
            <Field label="Password">
              <input
                required
                type="password"
                minLength={mode === "reset" ? 8 : 1}
                autoComplete={
                  mode === "reset" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
          {message && (
            <p role="status" className="warning-box">
              {message}
            </p>
          )}
          <Button disabled={busy} type="submit">
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "forgot"
                  ? "Send reset link"
                  : "Save password"}
          </Button>
        </form>
        <button
          className="table-link"
          onClick={() => {
            setMode(mode === "login" ? "forgot" : "login");
            setMessage("");
          }}
        >
          {mode === "login" ? "Forgot password?" : "Back to sign in"}
        </button>
        <div className="auth-footer">
          <ShieldCheck size={15} /> Secure administrator access
        </div>
      </div>
    </main>
  );
}
export default function LendingApp() {
  const [state, setState] = useState<State | null>(null);
  const [auth, setAuth] = useState<"loading" | "guest" | "ready" | "denied">(
    "loading",
  );
  const [page, setPage] = useState("Dashboard");
  const [today, setToday] = useState(manilaToday);
  const [period, setPeriod] = useState("This Month");
  const [custom, setCustom] = useState<[string, string]>([
    today.slice(0, 7) + "-01",
    today,
  ]);
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [modal, setModal] = useState<ModalType | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [reminder, setReminder] = useState(false);
  const [snoozeUntil, setSnoozeUntil] = useState(0);
  const [quick, setQuick] = useState(false);
  const [read, setRead] = useState<string[]>([]);
  const [accountMenu, setAccountMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const range =
    period === "Custom Date Range" ? custom : rangeFor(period, today);
  const load = async () => {
    if (!configured) {
      try {
        const existing = localStorage.getItem("tala-fictional-demo-v1");
        setState(existing ? JSON.parse(existing) : demoState());
      } catch {
        setState(demoState());
      }
      setAuth("ready");
      return;
    }
    if (new URLSearchParams(window.location.search).has("reset")) {
      setAuth("guest");
      return;
    }
    try {
      const request = await fetch("/api/state", { cache: "no-store" });
      if (request.status === 401) {
        setAuth("guest");
        return;
      }
      if (!request.ok) {
        setAuth("denied");
        return;
      }
      setState(await request.json());
      setAuth("ready");
    } catch {
      setAuth("denied");
    }
  };
  useEffect(() => {
    const initial = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      setToday(manilaToday());
    }, 15000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []); // initial load and Manila date refresh
  useEffect(() => {
    if (state && !configured) {
      try {
        localStorage.setItem("tala-fictional-demo-v1", JSON.stringify(state));
      } catch {
        /* Demo remains available in the current session. */
      }
    }
  }, [state]);
  useEffect(() => {
    if (state?.settings.name)
      document.title = `${state.settings.name} | Lending Management`;
  }, [state?.settings.name]);
  const reminders = useMemo(
    () =>
      state
        ? installmentDetails(state, today)
            .filter(
              (s) =>
                s.remaining > 0 &&
                s.due_date <= addDays(today, state.settings.upcoming_days) &&
                (s.daysOverdue
                  ? state.settings.overdue
                  : s.due_date === today
                    ? state.settings.due_today
                    : true),
            )
            .sort((a, b) => a.due_date.localeCompare(b.due_date))
        : [],
    [state, today],
  );
  const urgent = reminders.filter((r) => r.due_date <= today);
  const unread = reminders.filter(
    (r) => !read.includes(`${r.id}:${r.timing}`),
  ).length;
  useEffect(() => {
    if (
      state?.settings.popup &&
      urgent.length &&
      sessionStorage.getItem("tala-reminder-dismissed") !== today
    ) {
      const timer = setTimeout(() => setReminder(true), 650);
      return () => clearTimeout(timer);
    }
  }, [state?.settings.popup, urgent.length, today]);
  useEffect(() => {
    if (!snoozeUntil) return;
    const timer = setTimeout(
      () => {
        setSnoozeUntil(0);
        if (
          state?.settings.popup &&
          sessionStorage.getItem("tala-reminder-dismissed") !== today
        )
          setReminder(true);
      },
      Math.max(0, snoozeUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [snoozeUntil, state?.settings.popup, today]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  const navigate = (to: string) => {
    setPage(to);
    setMobile(false);
    setModal(null);
    window.scrollTo(0, 0);
  };
  const submit = async (command: Command): Promise<State | null> => {
    if (!state || busy) return null;
    setBusy(true);
    try {
      let next: State;
      if (!configured) {
        next = execute(state, command, today);
      } else {
        const result = await fetch("/api/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        });
        const data = await result.json();
        if (!result.ok) throw Error(data.error || "The request failed.");
        next = data;
      }
      setState(next);
      const outstanding = new Set(
        installmentDetails(next, today)
          .filter((row) => row.remaining > 0)
          .map((row) => `${row.id}:${row.timing}`),
      );
      setRead((previous) => previous.filter((key) => outstanding.has(key)));
      setToast({ message: "Changes saved successfully.", error: false });
      return next;
    } catch (e) {
      setToast({ message: (e as Error).message, error: true });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const close = () => setModal(null);
  const onPay = (loan?: string) => {
    setReminder(false);
    setModal({ kind: "payment", loan });
  };
  const onAccount = (id: string) => {
    setReminder(false);
    setModal({ kind: "loanProfile", id });
  };
  const onReverse: Reversal = (entity, id) =>
    setModal({ kind: "reverse", entity, id });
  const onReceipt = (payment: Payment) =>
    setModal({ kind: "receipt", payment });
  const onNote = (row: InstallmentDetail) => setModal({ kind: "note", row });
  const onCopy = async (row: InstallmentDetail) => {
    if (!state) return;
    const l = state.loans.find((l) => l.id === row.loan_id);
    const b = state.borrowers.find((b) => b.id === l?.borrower_id);
    const key = row.daysOverdue
      ? "overdue"
      : row.due_date === today
        ? "today"
        : "upcoming";
    const text = state.settings.templates[key]
      .replaceAll("[Name]", b?.nickname || b?.first_name || "")
      .replaceAll("[Amount]", peso(row.remaining))
      .replaceAll("[Date]", dateLabel(row.due_date));
    try {
      await navigator.clipboard.writeText(text);
      setToast({ message: "Reminder copied to clipboard.", error: false });
    } catch {
      setToast({ message: "Clipboard unavailable. " + text, error: true });
    }
  };
  const dismiss = () => {
    sessionStorage.setItem("tala-reminder-dismissed", today);
    setReminder(false);
  };
  const openNotifications = () => {
    setRead(reminders.map((r) => `${r.id}:${r.timing}`));
    setReminder(false);
    setModal({ kind: "notifications" });
  };
  if (auth === "loading")
    return (
      <div className="loading-page">
        <div className="brand-mark">
          <HandCoins size={25} />
        </div>
        <p>Preparing the workspace…</p>
      </div>
    );
  if (auth === "guest")
    return (
      <Auth
        onAuthenticated={() => {
          setAuth("loading");
          void load();
        }}
      />
    );
  if (auth === "denied")
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Administrator access required</h1>
          <p>
            Your account or database is not configured for administrator access.
          </p>
          <Button
            onClick={async () => {
              await browserClient().auth.signOut();
              setAuth("guest");
            }}
          >
            Sign out
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      </div>
    );
  if (!state) return null;
  const actions = [
    ["Add borrower", Users, () => setModal({ kind: "borrower" })],
    ["Release new loan", HandCoins, () => setModal({ kind: "loan" })],
    ["Record payment", ReceiptText, () => onPay()],
    ["Add capital", Wallet, () => setModal({ kind: "capital" })],
    ["Record expense", Coins, () => setModal({ kind: "expense" })],
  ] as const;
  const content = () => {
    switch (page) {
      case "Dashboard":
        return (
          <Dashboard
            state={state}
            today={today}
            range={range}
            onPay={onPay}
            onAccount={onAccount}
            onCopy={onCopy}
            onNavigate={navigate}
          />
        );
      case "Borrowers":
        return (
          <Borrowers
            state={state}
            onAdd={() => setModal({ kind: "borrower" })}
            onOpen={(borrower) =>
              setModal({ kind: "borrowerProfile", borrower })
            }
            onEdit={(borrower) => setModal({ kind: "borrower", borrower })}
            onArchive={(id) => void submit({ type: "archive", id })}
          />
        );
      case "Loans":
        return (
          <Loans
            state={state}
            onAdd={() => setModal({ kind: "loan" })}
            onAccount={onAccount}
            onPay={onPay}
          />
        );
      case "Collections":
        return (
          <Collections
            state={state}
            onAdd={() => onPay()}
            onReceipt={onReceipt}
            onReverse={onReverse}
          />
        );
      case "Payment Calendar":
        return (
          <PaymentCalendar
            state={state}
            today={today}
            onPay={onPay}
            onAccount={onAccount}
            onCopy={onCopy}
          />
        );
      case "Overdue Accounts":
        return (
          <Overdue
            state={state}
            today={today}
            onPay={onPay}
            onAccount={onAccount}
            onCopy={onCopy}
            onNote={onNote}
          />
        );
      case "Capital Management":
        return (
          <CapitalPage
            state={state}
            onAdd={() => setModal({ kind: "capital" })}
            onReverse={onReverse}
          />
        );
      case "Expenses":
        return (
          <Expenses
            state={state}
            today={today}
            onAdd={() => setModal({ kind: "expense" })}
            onReverse={onReverse}
          />
        );
      case "Reports":
        return <Reports state={state} today={today} range={range} />;
      case "Settings":
        return (
          <>
            <SettingsForm
              state={state}
              onSubmit={submit}
              demo={!configured}
              onDemo={(load) => {
                if (
                  window.confirm(
                    load
                      ? "Replace the fictional demo records with fresh sample data?"
                      : "Clear all fictional local demo records?",
                  )
                ) {
                  setState(load ? demoState() : emptyState());
                  setToast({
                    message: "Demo workspace updated.",
                    error: false,
                  });
                }
              }}
            />
            <details className="panel settings-panel">
              <summary>Transaction audit trail ({state.audit.length})</summary>
              {state.audit
                .slice()
                .reverse()
                .map((a) => (
                  <details className="audit-row" key={a.id}>
                    <summary>
                      {dateLabel(a.created_at, true)} · {a.action} ·{" "}
                      {a.reason || "Posted"}
                    </summary>
                    <pre>
                      {JSON.stringify(
                        {
                          administrator: a.administrator,
                          previous: a.previous,
                          next: a.next,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                ))}
            </details>
          </>
        );
      default:
        return null;
    }
  };
  const modalContent = () => {
    if (!modal) return null;
    switch (modal.kind) {
      case "borrower":
        return (
          <Modal
            title={modal.borrower ? "Edit borrower" : "Add borrower"}
            onClose={close}
          >
            <BorrowerForm
              borrower={modal.borrower}
              onSubmit={submit}
              onDone={(saved) =>
                modal.returnToLoan
                  ? setModal({ kind: "loan", borrower: saved.id })
                  : close()
              }
            />
          </Modal>
        );
      case "loan":
        return (
          <Modal
            title="Release new loan"
            description="Create a loan and review its full repayment schedule."
            wide
            onClose={close}
          >
            <LoanForm
              state={state}
              initial={modal.borrower}
              onSubmit={submit}
              onDone={close}
              onAddBorrower={() =>
                setModal({ kind: "borrower", returnToLoan: true })
              }
            />
          </Modal>
        );
      case "payment":
        return (
          <Modal
            title="Record payment"
            description="Apply payment to the oldest unpaid installment first."
            wide
            onClose={close}
          >
            <PaymentForm
              state={state}
              initial={modal.loan}
              onSubmit={submit}
              onDone={onReceipt}
            />
          </Modal>
        );
      case "capital":
      case "expense":
        return (
          <Modal
            title={
              modal.kind === "capital"
                ? "Capital transaction"
                : "Record expense"
            }
            onClose={close}
          >
            <TransactionForm
              type={modal.kind}
              onSubmit={submit}
              onDone={close}
            />
          </Modal>
        );
      case "borrowerProfile":
        return (
          <Modal title="Borrower profile" wide onClose={close}>
            <BorrowerProfile
              state={state}
              borrower={modal.borrower}
              onLoan={() =>
                setModal({ kind: "loan", borrower: modal.borrower.id })
              }
              onPay={onPay}
              onAccount={onAccount}
            />
          </Modal>
        );
      case "loanProfile":
        return (
          <Modal title="Loan account" wide onClose={close}>
            <LoanProfile
              state={state}
              id={modal.id}
              onPay={onPay}
              onReverse={onReverse}
              onReceipt={onReceipt}
              onCopy={onCopy}
              onNote={onNote}
            />
          </Modal>
        );
      case "receipt":
        return (
          <Modal title="Payment receipt" onClose={close}>
            <Receipt state={state} payment={modal.payment} />
          </Modal>
        );
      case "reverse":
        return (
          <Modal
            title={
              modal.entity === "loan" ? "Cancel loan" : "Reverse transaction"
            }
            onClose={close}
          >
            <CorrectionForm
              entity={modal.entity}
              id={modal.id}
              onSubmit={submit}
              onDone={close}
            />
          </Modal>
        );
      case "note":
        return (
          <Modal title="Collection follow-up" onClose={close}>
            <NoteForm
              state={state}
              row={modal.row}
              onSubmit={submit}
              onDone={close}
            />
          </Modal>
        );
      case "notifications":
        return (
          <Modal
            title="Collection reminders"
            description="Upcoming installments, due today and overdue balances."
            wide
            onClose={close}
          >
            <div className="mini-metrics">
              <div className="mini-card">
                <span>Overdue</span>
                <strong>
                  {peso(
                    sum(
                      reminders.filter((r) => r.daysOverdue),
                      (r) => r.remaining,
                    ),
                  )}
                </strong>
              </div>
              <div className="mini-card">
                <span>Due today</span>
                <strong>
                  {peso(
                    sum(
                      reminders.filter((r) => r.due_date === today),
                      (r) => r.remaining,
                    ),
                  )}
                </strong>
              </div>
            </div>
            <DueTable
              state={state}
              rows={reminders}
              onPay={onPay}
              onAccount={onAccount}
              onCopy={onCopy}
            />
            <div className="form-actions">
              <Button
                variant="outline"
                onClick={() => {
                  dismiss();
                  close();
                }}
              >
                Dismiss for today
              </Button>
              <Button onClick={close}>Close</Button>
            </div>
          </Modal>
        );
    }
  };
  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            {state.settings.logo ? (
              <Image
                src={state.settings.logo}
                alt="Business logo"
                width={43}
                height={43}
                unoptimized
              />
            ) : (
              <HandCoins size={24} />
            )}
          </div>
          <div className="brand-text">
            <strong>
              {state.settings.name}
              <span>.</span>
            </strong>
            <small>LENDING MANAGEMENT</small>
          </div>
          <button
            className="collapse-button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
          <button
            className="mobile-close"
            onClick={() => setMobile(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(([label, Icon], i) => (
            <div key={label}>
              {i === 6 && (
                <div className="nav-label finance-label">FINANCE</div>
              )}
              {i === 9 && (
                <div className="nav-label finance-label">PREFERENCES</div>
              )}
              <button
                title={label}
                onClick={() => navigate(label)}
                className={`nav-item ${page === label ? "active" : ""}`}
              >
                <Icon size={19} strokeWidth={1.9} />
                <span>{label}</span>
                {page === label && <span className="nav-active-indicator" />}
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-note">
            <ShieldCheck size={18} />
            <div>
              <strong>Private workspace</strong>
              <small>Administrator access</small>
            </div>
          </div>
          <button onClick={() => navigate("Settings")} className="sidebar-help">
            <CircleHelp size={18} />
            <span>Business settings</span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
      {mobile && (
        <div className="mobile-overlay" onClick={() => setMobile(false)} />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <Button
              className="mobile-toggle"
              variant="ghost"
              size="icon"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </Button>
            <span className="breadcrumb">
              Workspace <ChevronRight size={14} /> <strong>{page}</strong>
            </span>
          </div>
          <div className="topbar-right">
            <div className="top-date">
              <CalendarDays size={16} /> {dateLabel(today)}
            </div>
            <button
              className="notification-button"
              onClick={openNotifications}
              aria-label={`Notifications, ${unread} unread`}
            >
              <Bell size={21} />
              {unread > 0 && <span>{unread > 9 ? "9+" : unread}</span>}
            </button>
            <div className="account-wrap">
              <button
                className="account-button"
                onClick={() => setAccountMenu(!accountMenu)}
              >
                <span className="avatar">A</span>
                <span className="account-label">
                  <strong>Administrator</strong>
                  <small>{testMode ? "Test account" : configured ? "Admin account" : "Local demo"}</small>
                </span>
                <ChevronDown size={15} />
              </button>
              {accountMenu && (
                <div className="dropdown">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      navigate("Settings");
                      setAccountMenu(false);
                    }}
                  >
                    <SettingsIcon size={15} /> Settings
                  </Button>
                  {configured && (
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await browserClient().auth.signOut();
                        setState(null);
                        setAuth("guest");
                        setAccountMenu(false);
                      }}
                    >
                      <LogOut size={16} /> Sign out
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="main-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="status-dot" />{" "}
                {testMode ? "PERSONAL TEST WORKSPACE · FICTIONAL RECORDS ONLY" : configured ? "LENDING WORKSPACE" : "FICTIONAL DEMO WORKSPACE"}
              </div>
              <h1>{page}</h1>
              <p>{labels[page]}</p>
            </div>
            <div className="page-actions">
              {(page === "Dashboard" || page === "Reports") && (
                <div className="date-filter">
                  <CalendarDays size={17} />
                  <select
                    aria-label="Date filter"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  >
                    {[
                      "Today",
                      "This Week",
                      "Last Week",
                      "This Month",
                      "Last Month",
                      "This Year",
                      "All Time",
                      "Custom Date Range",
                    ].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="quick-wrap">
                <Button onClick={() => setQuick(!quick)}>
                  <Plus size={19} /> Quick action <ChevronDown size={15} />
                </Button>
                {quick && (
                  <div className="dropdown">
                    {actions.map(([label, Icon, action]) => (
                      <Button
                        key={label}
                        variant="ghost"
                        onClick={() => {
                          action();
                          setQuick(false);
                        }}
                      >
                        <Icon size={17} />
                        {label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          {period === "Custom Date Range" &&
            (page === "Dashboard" || page === "Reports") && (
              <div className="custom-filter">
                <Field label="From">
                  <input
                    type="date"
                    value={custom[0]}
                    max={custom[1]}
                    onChange={(e) => setCustom([e.target.value, custom[1]])}
                  />
                </Field>
                <Field label="To">
                  <input
                    type="date"
                    value={custom[1]}
                    min={custom[0]}
                    onChange={(e) => setCustom([custom[0], e.target.value])}
                  />
                </Field>
              </div>
            )}
          {page === "Dashboard" && (
            <div className="quick-actions-strip">
              {actions.map(([label, Icon, action]) => (
                <button key={label} onClick={action}>
                  <span>
                    <Icon size={17} />
                  </span>
                  {label}
                  <ArrowUpRight size={14} className="quick-arrow" />
                </button>
              ))}
            </div>
          )}
          {content()}
        </main>
        <footer className="site-footer">
          <span>{state.settings.name} · Lending Management</span>
          <span>All amounts in PHP · Asia/Manila</span>
        </footer>
      </div>
      {reminder && !snoozeUntil && !modal && urgent.length > 0 && (
        <aside className="reminder-popup" role="status">
          <div className="reminder-header">
            <div>
              <AlertCircle size={21} />
              <strong>Collection reminders</strong>
            </div>
            <button aria-label="Close reminders" onClick={dismiss}>
              <X size={18} />
            </button>
          </div>
          <div className="reminder-content">
            <div className="reminder-count">
              <div>
                <span>Overdue installments</span>
                <strong>{urgent.filter((r) => r.daysOverdue).length}</strong>
                <small>
                  {peso(
                    sum(
                      urgent.filter((r) => r.daysOverdue),
                      (r) => r.remaining,
                    ),
                  )}
                </small>
              </div>
              <div>
                <span>Due today</span>
                <strong>
                  {urgent.filter((r) => r.due_date === today).length}
                </strong>
                <small>
                  {peso(
                    sum(
                      urgent.filter((r) => r.due_date === today),
                      (r) => r.remaining,
                    ),
                  )}
                </small>
              </div>
            </div>
            <details className="urgent-details">
              <summary>View {urgent.length} urgent installments</summary>
              <div className="urgent-list">
                {urgent.map((row) => {
                  const loan = state.loans.find((l) => l.id === row.loan_id);
                  const borrower = state.borrowers.find(
                    (b) => b.id === loan?.borrower_id,
                  );
                  return (
                    <div key={row.id} className="urgent-item">
                      <strong>
                        {borrower?.first_name} {borrower?.last_name} ·{" "}
                        {loan?.ref}
                      </strong>
                      <small>
                        {dateLabel(row.due_date, true)} ·{" "}
                        {row.daysOverdue
                          ? `${row.daysOverdue} days overdue`
                          : "Due today"}
                      </small>
                      <div>
                        Scheduled {peso(row.total)} · Paid {peso(row.paid)}
                      </div>
                      <strong>Remaining {peso(row.remaining)}</strong>
                      <div className="row-actions">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onAccount(row.loan_id)}
                        >
                          View account
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onPay(row.loan_id)}
                        >
                          Record payment
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void onCopy(row)}
                        >
                          Copy reminder
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
            <div className="reminder-actions">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setReminder(false);
                  setSnoozeUntil(Date.now() + 15 * 60 * 1000);
                }}
              >
                Remind me later
              </Button>
              <Button size="sm" onClick={openNotifications}>
                View reminders <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        </aside>
      )}
      <ModalFeedback.Provider value={toast?.error ? toast.message : null}>
        {modalContent()}
      </ModalFeedback.Provider>
      {toast && !(modal && toast.error) && (
        <div
          className={`toast ${toast.error ? "toast-error" : ""}`}
          role="status"
        >
          {toast.error ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
          <span>{toast.message}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
