interface PagesBindings {
  BACKEND?: Fetcher;
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: PagesBindings): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.BACKEND) {
      return Response.json({ error: 'El servicio todavía no está configurado.' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
    // Preserve URL, Origin, bearer token and body. The backend verifies identity
    // and same-origin writes; the browser never chooses a forwarding destination.
    return env.BACKEND.fetch(request);
  },
};
