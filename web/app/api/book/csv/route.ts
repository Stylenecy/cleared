import { ApiError, apiFailure, guardRequest } from "../../../../lib/api-security";
import { closeCsv } from "../../../../lib/book";
import { EXPLORER, loadBook } from "../../../../lib/book-chain";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    guardRequest(request, "book");
    const book = await loadBook();
    const day = book.fetchedAt.slice(0, 10);
    return new Response(closeCsv(book, EXPLORER), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cleared-close-${day}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiFailure(
      error instanceof ApiError ? error : new ApiError(502, "Aevum RPC did not answer."),
      "Aevum RPC did not answer.",
    );
  }
}
