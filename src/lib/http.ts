export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) {
    throw new Error("A same-origin request is required.");
  }

  let actualOrigin: string;
  let expectedOrigin: string;
  try {
    actualOrigin = new URL(origin).origin;
    expectedOrigin = new URL(process.env.APP_ORIGIN || request.url).origin;
  } catch {
    throw new Error("Cross-origin request rejected.");
  }
  if (actualOrigin !== expectedOrigin) {
    throw new Error("Cross-origin request rejected.");
  }
}

export function requestAddress(request: Request): string {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected server error.";
}
