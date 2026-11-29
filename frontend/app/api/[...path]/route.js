// Forwards /api/* from the browser to the Express backend.
// BACKEND_URL is read at request time, so the same build works locally
// (http://localhost:4000) and in Docker Compose (http://backend:4000).

export const dynamic = "force-dynamic";

async function forward(req, { params }) {
  const { path } = await params;
  const base = process.env.BACKEND_URL || "http://localhost:4000";
  const url = `${base}/api/${path.map(encodeURIComponent).join("/")}${new URL(req.url).search}`;
  try {
    const reqHeaders = { "Content-Type": "application/json" };
    const auth = req.headers.get("authorization");
    if (auth) reqHeaders.Authorization = auth; // the login token
    // Device details for "Active sessions" and the per-device login lock.
    const ua = req.headers.get("user-agent");
    if (ua) reqHeaders["User-Agent"] = ua;
    const xff = req.headers.get("x-forwarded-for");
    if (xff) reqHeaders["X-Forwarded-For"] = xff;
    const res = await fetch(url, {
      method: req.method,
      headers: reqHeaders,
      body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.text(),
      cache: "no-store",
    });
    const resHeaders = { "Content-Type": res.headers.get("content-type") || "application/json" };
    const disposition = res.headers.get("content-disposition");
    if (disposition) resHeaders["Content-Disposition"] = disposition; // file downloads
    for (const h of ["cache-control", "retry-after"]) if (res.headers.get(h)) resHeaders[h] = res.headers.get(h);
    // 204/304 responses must not carry a body (Response() throws otherwise).
    const body = [204, 304].includes(res.status) ? null : await res.arrayBuffer();
    return new Response(body, { status: res.status, headers: resHeaders });
  } catch {
    return Response.json({ error: "Backend is not reachable. Is it running on " + base + "?" }, { status: 502 });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
