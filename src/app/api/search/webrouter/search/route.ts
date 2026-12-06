import { NextResponse, type NextRequest } from "next/server";
import { WEBROUTER_BASE_URL } from "@/constants/urls";

export const runtime = "edge";

// The browser's way to the WebRouter search endpoint, which sends no CORS
// headers. Only a query and a result count are passed on.
const WEBROUTER_API_BASE_URL =
  process.env.WEBROUTER_API_BASE_URL || WEBROUTER_BASE_URL;

export async function POST(req: NextRequest) {
  const { query, max_results } = await req.json().catch(() => ({}));
  if (typeof query !== "string" || typeof max_results !== "number") {
    return NextResponse.json(
      { error: "Send a query and max_results" },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(`${WEBROUTER_API_BASE_URL}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: req.headers.get("Authorization") || "",
      },
      body: JSON.stringify({ query, max_results }),
    });
    return new NextResponse(response.body, {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof Error) {
      console.error(error);
      return NextResponse.json(
        { code: 500, message: error.message },
        { status: 500 },
      );
    }
  }
}
