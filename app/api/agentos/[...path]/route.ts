import { NextRequest, NextResponse } from "next/server";

const maxBodyBytes = 5 * 1024 * 1024;

async function readBody(req: NextRequest) {
  if (!req.body) return undefined;
  if (Number(req.headers.get("content-length")) > maxBodyBytes) return null;
  // Count streamed bytes too, even when Content-Length is absent.
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

async function proxy(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  if (
    !/^(chat|session|login|logout|plan|documents|python|market|config|workflows(?:\/[a-zA-Z0-9_-]+)?|runs(?:\/[a-zA-Z0-9_-]+(?:\/cancel)?)?|memory(?:\/\d+)?)$/.test(
      path.join("/"),
    )
  )
    return NextResponse.json({ detail: "Invalid endpoint" }, { status: 404 });
  const origin = req.headers.get("origin");
  if (origin && origin !== (process.env.APP_ORIGIN || req.nextUrl.origin))
    return NextResponse.json({ detail: "Origin denied" }, { status: 403 });
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Session": req.cookies.get("nd_session")?.value || "",
  };
  if (process.env.NEURALDATA_ACCESS_TOKEN)
    headers.Authorization = "Bearer " + process.env.NEURALDATA_ACCESS_TOKEN;
  try {
    const body = ["GET", "DELETE"].includes(req.method)
      ? undefined
      : await readBody(req);
    if (body === null)
      return NextResponse.json({ detail: "Request exceeds 5 MiB" }, { status: 413 });
    const upstream = await fetch(
      (process.env.NEURALDATA_BACKEND_URL || "http://127.0.0.1:8000") +
        "/api/" +
        path.join("/") +
        req.nextUrl.search,
      {
        method: req.method,
        headers,
        body,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(75000),
      },
    );
    if (upstream.ok && ["login", "logout"].includes(path[0])) {
      const payload = await upstream.json();
      const out = NextResponse.json({ ok: true });
      out.headers.set("Cache-Control", "no-store");
      out.cookies.set("nd_session", payload.token || "", {
        httpOnly: true,
        sameSite: "strict",
        secure: (process.env.APP_ORIGIN || req.nextUrl.origin).startsWith(
          "https:",
        ),
        maxAge: payload.token ? 28800 : 0,
        path: "/",
      });
      return out;
    }
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { detail: "Backend unavailable. Start FastAPI on port 8000." },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };
