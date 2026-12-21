import { emptyState, State, METHODS } from "./model";
import { execute, loanDetails } from "./finance";
import { addDays, manilaToday } from "./dates";
export function demoState(today = manilaToday()): State {
  let state = emptyState();
  const run = (command: Parameters<typeof execute>[1]) => {
    state = execute(state, command, today);
  };
  run({
    type: "capital",
    data: {
      type: "Initial Capital",
      date: addDays(today, -75),
      amount: 15000000,
      notes: "Fictional opening investment",
    },
  });
  run({
    type: "capital",
    data: {
      type: "Additional Capital",
      date: addDays(today, -19),
      amount: 5000000,
      notes: "Fictional reinvestment",
    },
  });
  const people = [
    ["Maria", "Santos"],
    ["Juan", "Reyes"],
    ["Ana", "Cruz"],
    ["Paolo", "Garcia"],
    ["Liza", "Mendoza"],
    ["Ramon", "Dela Cruz"],
    ["Grace", "Villanueva"],
    ["Jose", "Bautista"],
    ["Michelle", "Navarro"],
    ["Carlo", "Flores"],
  ];
  people.forEach(([first_name, last_name], i) =>
    run({
      type: "borrower",
      data: {
        first_name,
        last_name,
        middle_name: "",
        nickname: "",
        mobile: `09XX XXX ${String(i + 1).padStart(4, "0")}`,
        email: "",
        address: "Fictional address, Metro Manila",
        method: METHODS[i % 3],
        notes: "Demo borrower",
      },
    }),
  );
  const specs = [
    [0, 10000, 4, 7, 0],
    [1, 8000, 4, 15, 2500],
    [2, 12000, 6, 6, 0],
    [3, 5000, 2, 25, 5500],
    [4, 15000, 6, 20, 3250],
    [5, 6000, 4, 7, 800],
    [6, 9000, 4, 12, 0],
    [7, 7000, 4, 3, 0],
    [8, 11000, 5, 8, 2500],
    [9, 4000, 2, 32, 4400],
    [0, 6500, 3, 36, 7475],
    [2, 4500, 3, 2, 0],
    [4, 10000, 4, 35, 12000],
    [7, 7500, 4, 9, 2250],
    [9, 8500, 6, 4, 0],
  ];
  specs.forEach(([person, amount, weeks, days, paid], i) => {
    const borrower = state.borrowers[person];
    const release_date = addDays(today, -days);
    run({
      type: "loan",
      data: {
        borrower_id: borrower.id,
        principal: amount * 100,
        weeks,
        rate_bps: 500,
        release_date,
        method: METHODS[i % 3],
        reference: "",
        notes: "Fictional loan",
      },
      confirm_existing: true,
    });
    const loan = loanDetails(state, today).at(-1)!;
    if (paid)
      run({
        type: "payment",
        data: {
          loan_id: loan.id,
          amount: Math.min(paid * 100, loan.outstanding),
          date: addDays(release_date, Math.min(days, 7)),
          method: borrower.method,
          reference: "",
          notes: "Demo collection",
        },
        request_id: crypto.randomUUID(),
      });
  });
  run({
    type: "expense",
    data: {
      date: addDays(today, -2),
      category: "Transportation",
      description: "Collection route",
      amount: 35000,
      method: "Cash",
      notes: "Demo expense",
    },
  });
  run({
    type: "expense",
    data: {
      date: today,
      category: "E-wallet Fees",
      description: "Transfer fees",
      amount: 12500,
      method: "GCash",
      notes: "Demo expense",
    },
  });
  return state;
}
