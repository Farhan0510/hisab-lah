import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  request: Request
) {
  const requestUrl =
    new URL(request.url);

  const code =
    requestUrl.searchParams.get(
      "code"
    );

  const next =
    requestUrl.searchParams.get(
      "next"
    ) || "/dashboard";

  const safeNext =
    next.startsWith("/") &&
    !next.startsWith("//")
      ? next
      : "/dashboard";

  if (code) {
    const supabase =
      await createClient();

    const {
      error:
        exchangeError,
    } =
      await supabase.auth
        .exchangeCodeForSession(
          code
        );

    if (!exchangeError) {
      // =====================================
      // ENSURE PROFILE EXISTS
      // =====================================

      const {
        data: { user },
      } =
        await supabase.auth
          .getUser();

      if (user) {
        const {
          error:
            profileError,
        } =
          await supabase
            .from("profiles")
            .upsert(
              {
                id: user.id,
              },
              {
                onConflict:
                  "id",

                ignoreDuplicates:
                  true,
              }
            );

        if (profileError) {
          console.error(
            "Profile bootstrap error:",
            profileError
          );
        }
      }

      return NextResponse.redirect(
        new URL(
          safeNext,
          requestUrl.origin
        )
      );
    }
  }

  return NextResponse.redirect(
    new URL(
      `/login?error=${encodeURIComponent(
        "Authentication link is invalid or has expired."
      )}`,
      requestUrl.origin
    )
  );
}