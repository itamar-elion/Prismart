// The portals are slow and sometimes drop a request, and one of them needs its cookies kept.

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const TRIES = 4;

export class Http {
  private cookies = new Map<string, string>();
  private readonly send: Fetch;
  private readonly wait: (ms: number) => Promise<unknown>;

  constructor(send: Fetch = (url, init) => fetch(url, init), wait = (ms: number) => new Promise((done) => setTimeout(done, ms))) {
    this.send = send;
    this.wait = wait;
  }

  async get(url: string): Promise<Response> {
    return this.request(url, {});
  }

  async post(url: string, form: Record<string, string>): Promise<Response> {
    return this.request(url, { method: 'POST', body: new URLSearchParams(form) });
  }

  async bytes(url: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.get(url)).arrayBuffer());
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await this.follow(url, init);
        if (response.ok) return response;
        await response.body?.cancel();
        throw Object.assign(new Error(`${new URL(url).host} answered ${response.status}`), { status: response.status });
      } catch (error) {
        const status = (error as { status?: number }).status;
        const hopeless = status !== undefined && status < 500 && status !== 408 && status !== 429;
        if (attempt === TRIES || hopeless) throw error;
      }
      await this.wait(1000 * 2 ** attempt);
    }
  }

  /** Follows redirects by hand, because a cookie set on the way has to be sent on the next hop. */
  private async follow(start: string, init: RequestInit): Promise<Response> {
    let url = start;
    let options = init;
    const { origin } = new URL(start);
    for (let hop = 0; hop < 6; hop++) {
      const headers: Record<string, string> = { 'user-agent': 'Mozilla/5.0 (Prismart; price transparency files)' };
      if (this.cookies.size && new URL(url).origin === origin) {
        headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
      }
      const response = await this.send(url, { ...options, headers, redirect: 'manual', signal: AbortSignal.timeout(120_000) });
      if (new URL(url).origin === origin) {
        for (const cookie of response.headers.getSetCookie()) {
          const [, name, value] = /^([^=;]+)=([^;]*)/.exec(cookie) ?? [];
          if (name) this.cookies.set(name.trim(), value ?? '');
        }
      }
      const next = response.headers.get('location');
      if (response.status < 300 || response.status >= 400 || !next) return response;
      await response.body?.cancel();
      url = new URL(next, url).href;
      options = {};
    }
    throw new Error(`${new URL(start).host} keeps redirecting`);
  }
}
