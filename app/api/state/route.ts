import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
async function client() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (entries) =>
          entries.forEach(({ name, value, options }) =>
            store.set(name, value, options),
          ),
      },
    },
  );
}
async function run(request?: Request) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 },
    );
  try {
    const supabase = await client();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user)
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const result = request
      ? await supabase.rpc("apply_command", { command: await request.json() })
      : await supabase.rpc("app_state");
    if (result.error) {
      const message =
        result.error.code === "42501"
          ? "Administrator access required."
          : result.error.code === "P0001"
            ? result.error.message
            : "The operation could not be completed. Check the input and try again.";
      return NextResponse.json(
        { error: message },
        { status: result.error.code === "42501" ? 403 : 400 },
      );
    }
    return NextResponse.json(result.data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process the request." },
      { status: 400 },
    );
  }
}
export async function GET() {
  return run();
}
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  return run(request);
}
