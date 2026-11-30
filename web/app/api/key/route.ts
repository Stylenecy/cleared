import { apiFailure, guardRequest } from "../../../lib/api-security";
import { publicAgentKey } from "../../../lib/public-agent";
import { bookConfig } from "../../../lib/book-chain";

export const dynamic = "force-dynamic";

// The published agent key, straight from this deployment's environment (no chain read).
export async function GET(request: Request) {
  try {
    guardRequest(request, "config");
    return Response.json(
      { agent: bookConfig()?.publicAgent ?? null, key: publicAgentKey() ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error, "Could not read the agent key.");
  }
}
