export type ID = string;
export type Money = number; // integer centavos; bounded below Number.MAX_SAFE_INTEGER
export const METHODS = [
  "Cash",
  "GCash",
  "Maya",
  "Bank Transfer",
  "Other",
] as const;
export const CATEGORIES = [
  "Bank Transfer Fees",
  "E-wallet Fees",
  "Transportation",
  "Communication",
  "Office Supplies",
  "Collection Expenses",
  "Other",
];
export type Method = (typeof METHODS)[number];
export type Borrower = {
  id: ID;
  ref: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  nickname: string;
  mobile: string;
  email: string;
  address: string;
  method: Method;
  notes: string;
  created_at: string;
  archived: boolean;
};
export type Loan = {
  id: ID;
  ref: string;
  borrower_id: ID;
  principal: Money;
  rate_bps: number;
  weeks: number;
  release_date: string;
  method: Method;
  reference: string;
  notes: string;
  allow_advance: boolean;
  repayment_rules: typeof repaymentRules;
  cancelled: boolean;
  created_at: string;
};
export const repaymentRules = {
  interest: "flat_original_principal",
  allocation: "oldest_installment_interest_first",
  frequency_days: 7,
  advance_interest: false,
  late_fees: false,
  early_settlement: "original_interest_payable",
} as const;
export type Installment = {
  id: ID;
  loan_id: ID;
  week: number;
  due_date: string;
  principal: Money;
  interest: Money;
};
export type Payment = {
  id: ID;
  ref: string;
  loan_id: ID;
  date: string;
  amount: Money;
  method: Method;
  reference: string;
  notes: string;
  reversed: boolean;
  created_at: string;
  request_id: string;
};
export type Allocation = {
  payment_id: ID;
  installment_id: ID;
  principal: Money;
  interest: Money;
};
export type Capital = {
  id: ID;
  type:
    | "Initial Capital"
    | "Additional Capital"
    | "Capital Withdrawal"
    | "Owner's Withdrawal";
  date: string;
  amount: Money;
  notes: string;
  reversed: boolean;
  created_at: string;
};
export type Expense = {
  id: ID;
  date: string;
  category: string;
  description: string;
  amount: Money;
  method: Method;
  notes: string;
  reversed: boolean;
  created_at: string;
};
export type CollectionNote = {
  id: ID;
  borrower_id: ID;
  loan_id: ID;
  installment_id: ID | null;
  date: string;
  type: string;
  notes: string;
  promised_date: string | null;
  created_at: string;
};
export type Audit = {
  id: ID;
  action: string;
  entity_id: ID | null;
  previous: unknown;
  next: unknown;
  reason: string;
  created_at: string;
  administrator: string;
};
export type Settings = {
  name: string;
  logo: string;
  currency: "PHP";
  timezone: "Asia/Manila";
  contact: string;
  rate_bps: number;
  weeks: number;
  max_weeks: number;
  allow_advance: boolean;
  popup: boolean;
  upcoming_days: number;
  due_today: boolean;
  overdue: boolean;
  templates: { today: string; overdue: string; upcoming: string };
};
export const defaultSettings: Settings = {
  name: "TALA",
  logo: "",
  currency: "PHP",
  timezone: "Asia/Manila",
  contact: "",
  rate_bps: 500,
  weeks: 4,
  max_weeks: 52,
  allow_advance: true,
  popup: true,
  upcoming_days: 7,
  due_today: true,
  overdue: true,
  templates: {
    today:
      "Hi [Name]! Friendly reminder lang po that your payment of [Amount] is due today, [Date]. Kindly send your payment confirmation once settled. Thank you!",
    overdue:
      "Hi [Name]! Friendly reminder lang po regarding your remaining payment of [Amount], which was due on [Date]. Please let us know when we can expect your payment. Thank you!",
    upcoming:
      "Hi [Name]! This is a friendly reminder that your payment of [Amount] is due on [Date]. Thank you!",
  },
};
export type State = {
  borrowers: Borrower[];
  loans: Loan[];
  installments: Installment[];
  payments: Payment[];
  allocations: Allocation[];
  capital: Capital[];
  expenses: Expense[];
  notes: CollectionNote[];
  audit: Audit[];
  settings: Settings;
  requests: string[];
};
export const emptyState = (): State => ({
  borrowers: [],
  loans: [],
  installments: [],
  payments: [],
  allocations: [],
  capital: [],
  expenses: [],
  notes: [],
  audit: [],
  settings: structuredClone(defaultSettings),
  requests: [],
});
export type Command =
  | {
      type: "borrower";
      data: Omit<Borrower, "id" | "ref" | "created_at" | "archived"> & {
        id?: ID;
      };
    }
  | { type: "archive"; id: ID }
  | {
      type: "loan";
      data: Omit<
        Loan,
        | "id"
        | "ref"
        | "cancelled"
        | "created_at"
        | "allow_advance"
        | "repayment_rules"
      >;
      confirm_existing: boolean;
    }
  | {
      type: "payment";
      data: Omit<
        Payment,
        "id" | "ref" | "reversed" | "created_at" | "request_id"
      >;
      request_id: ID;
    }
  | { type: "capital"; data: Omit<Capital, "id" | "reversed" | "created_at"> }
  | { type: "expense"; data: Omit<Expense, "id" | "reversed" | "created_at"> }
  | { type: "note"; data: Omit<CollectionNote, "id" | "created_at"> }
  | {
      type: "reverse";
      entity: "payment" | "capital" | "expense" | "loan";
      id: ID;
      reason: string;
    }
  | { type: "settings"; data: Settings };
export const nameOf = (b?: Borrower) =>
  b ? `${b.first_name} ${b.last_name}` : "Unknown borrower";
