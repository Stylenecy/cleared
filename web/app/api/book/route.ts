import { ApiError, apiFailure, guardRequest } from "../../../lib/api-security";
import { loadBook } from "../../../lib/book-chain";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    guardRequest(request, "book");
    return Response.json(await loadBook(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiFailure(
      error instanceof ApiError ? error : new ApiError(502, "Aevum RPC did not answer."),
      "Aevum RPC did not answer.",
    );
  }
}
