import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { State, Command } from "../lib/model";
import { addDays, manilaToday, rangeFor } from "../lib/dates";
import { summary } from "../lib/finance";

test("PostgreSQL migration, administrator authorization, atomic financial RPC, idempotency and reversals", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  try {
    await db.exec(
      `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`,
    );
    await db.exec("alter default privileges in schema public grant execute on functions to anon;");
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612210001_initial.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261221141447_restrict_anonymous_admin_check.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const admin = crypto.randomUUID(),
      other = crypto.randomUUID();
    await db.query("insert into auth.users(id) values ($1),($2)", [
      admin,
      other,
    ]);
    await db.query("insert into public.profiles(id) values ($1)", [admin]);
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.is_admin()"));
    await assert.rejects(db.query("select * from public.borrowers"));
    await assert.rejects(db.query("select public.app_state()"));
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    await assert.rejects(db.query("select public.app_state()"));
    assert.equal(
      (await db.query("select * from public.borrowers")).rows.length,
      0,
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      admin,
    ]);
    await assert.rejects(
      db.query(
        "insert into public.capital_transactions(type,date,amount,administrator) values ('Initial Capital',current_date,100,$1)",
        [admin],
      ),
    );
    const rpc = async (command: Command) => {
      const result = await db.query<{ state: State }>(
        "select public.apply_command($1::jsonb) state",
        [JSON.stringify(command)],
      );
      return result.rows[0].state;
    };
    const today = manilaToday();
    const range = rangeFor("All Time", today);
    let state = await rpc({
      type: "capital",
      data: {
        type: "Initial Capital",
        date: addDays(today, -60),
        amount: 10000000,
        notes: "",
      },
    });
    assert.equal(state.capital.length, 1);
    state = await rpc({
      type: "borrower",
      data: {
        first_name: "Demo",
        middle_name: "",
        last_name: "Test",
        nickname: "",
        mobile: "09XX",
        email: "",
        address: "",
        method: "Cash",
        notes: "",
      },
    });
    const loanData = {
      borrower_id: state.borrowers[0].id,
      principal: 1000000,
      rate_bps: 500,
      weeks: 4,
      release_date: addDays(today, -8),
      method: "Cash" as const,
      reference: "",
      notes: "",
    };
    state = await rpc({
      type: "loan",
      data: loanData,
      confirm_existing: false,
    });
    const first = summary(state, range, today);
    assert.deepEqual(
      [
        first.cash,
        first.outstandingPrincipal,
        first.remainingInterest,
        first.receivables,
      ],
      [9000000, 1000000, 200000, 1200000],
    );
    await assert.rejects(
      rpc({
        type: "loan",
        data: { ...loanData, principal: 10000000 },
        confirm_existing: true,
      }),
      /Insufficient/,
    );
    const command: Command = {
      type: "payment",
      data: {
        loan_id: state.loans[0].id,
        date: today,
        amount: 300000,
        method: "Cash",
        reference: "",
        notes: "",
      },
      request_id: crypto.randomUUID(),
    };
    state = await rpc(command);
    const paid = summary(state, range, today);
    assert.deepEqual(
      [
        paid.cash,
        paid.principal,
        paid.interest,
        paid.outstandingPrincipal,
        paid.remainingInterest,
        paid.receivables,
      ],
      [9300000, 250000, 50000, 750000, 150000, 900000],
    );
    state = await rpc(command);
    assert.equal(state.payments.length, 1);
    assert.equal(
      (
        await db.query(
          "select * from public.notifications where reminder_type='overdue'",
        )
      ).rows.length,
      0,
    );
    state = await rpc({
      type: "expense",
      data: {
        date: today,
        category: "Other",
        description: "Fee",
        amount: 10000,
        method: "Cash",
        notes: "",
      },
    });
    assert.equal(summary(state, range, today).result, 40000);
    // Two queued requests each claim the entire balance. Only one may commit.
    const settle: Command = {
      ...command,
      data: { ...command.data, amount: 900000 },
      request_id: crypto.randomUUID(),
    };
    const attempts = await Promise.allSettled([
      rpc(settle),
      rpc({ ...settle, request_id: crypto.randomUUID() }),
    ]);
    assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((x) => x.status === "rejected").length, 1);
    state = (
      await db.query<{ state: State }>("select public.app_state() state")
    ).rows[0].state;
    const final = summary(state, range, today);
    assert.deepEqual(
      [
        final.cash,
        final.outstandingPrincipal,
        final.receivables,
        final.interest,
        final.result,
      ],
      [10190000, 0, 0, 200000, 190000],
    );
    state = await rpc({
      type: "reverse",
      entity: "payment",
      id: state.payments[0].id,
      reason: "Correction",
    });
    assert.equal(summary(state, range, today).receivables, 300000);
    assert.equal(state.audit.at(-1)?.reason, "Correction");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    assert.equal(
      (await db.query("select * from public.borrowers")).rows.length,
      0,
    );
    await assert.rejects(rpc({ type: "archive", id: state.borrowers[0].id }));
  } finally {
    await db.close();
  }
});
