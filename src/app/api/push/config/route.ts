import { getWebPushPublicKey } from "@/lib/push-notifications";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const publicKey = getWebPushPublicKey();
  return Response.json(
    { enabled: publicKey !== null, publicKey },
    { headers: { "Cache-Control": "no-store" } }
  );
}
