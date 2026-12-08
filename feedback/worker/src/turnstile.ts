export async function verifyChallenge(
  env: Env,
  hostname: string,
  action: string,
  token: string,
): Promise<200 | 403 | 503> {
  if (
    !env.TURNSTILE_SECRET_KEY ||
    (env.ENVIRONMENT !== "local" && /^[123]x0+/.test(env.TURNSTILE_SECRET_KEY))
  )
    return 503;
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) return 503;
  const result = await response.json<{
    success: boolean;
    hostname?: string;
    action?: string;
  }>();
  return result.success === true &&
    (env.ENVIRONMENT === "local" ||
      (result.hostname === hostname && result.action === action))
    ? 200
    : 403;
}
