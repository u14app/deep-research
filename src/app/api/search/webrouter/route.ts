import { NextResponse, type NextRequest } from "next/server";
import { WEBROUTER_BASE_URL } from "@/constants/urls";

// The browser's way to WebRouter's MCP server: the server refuses requests
// that come straight from a web page, so they pass through here.
const WEBROUTER_MCP_URL = process.env.WEBROUTER_MCP_URL || WEBROUTER_BASE_URL;
const FORWARDED_HEADERS = [
  "Content-Type",
  "Accept",
  "Authorization",
  "Mcp-Session-Id",
  "Mcp-Protocol-Version",
];

export async function POST(req: NextRequest) {
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const response = await fetch(WEBROUTER_MCP_URL, {
      method: "POST",
      headers,
      body: await req.text(),
    });
    const responseHeaders = new Headers();
    for (const name of ["Content-Type", "Mcp-Session-Id"]) {
      const value = response.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new NextResponse(response.body, {
      status: response.status,
      headers: responseHeaders,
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
