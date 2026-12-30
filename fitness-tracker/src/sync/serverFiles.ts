// A person's files on the sync server (/__sync/files/<app>): Fitness's progress photos and
// Goals's attached files. Only their owner can open them. The synced document holds just the
// file's id.
// SHARED FILE: the same copy lives in fitness-tracker and goals-tracker; change both together.

export type FileProblem = 'offline' | 'type' | 'size' | 'failed';

/** Says what went wrong; each app words it in the person's language. */
export class FileError extends Error {
  problem: FileProblem;
  constructor(problem: FileProblem) {
    super(problem);
    this.problem = problem;
  }
}

export interface StoredFile {
  id: string;
  mime: string;
  size: number;
}

export interface ServerFiles {
  /** Resolves only once the server has every byte. */
  upload: (body: Blob) => Promise<StoredFile>;
  /** undefined: the server has no such file. Throws when it couldn't be asked. */
  read: (id: string) => Promise<Blob | undefined>;
  /** Moves it to the server's trash (kept 30 days). */
  trash: (id: string) => Promise<void>;
  /** For an <img>. */
  url: (id: string) => string;
}

export function createServerFiles(
  app: 'fitness' | 'goals',
  { devUser = null, fetchImpl }: { devUser?: string | null; fetchImpl?: typeof fetch } = {},
): ServerFiles {
  const base = `/__sync/files/${app}`;
  const headers: Record<string, string> = devUser ? { 'X-Orbit-Dev-User': devUser } : {};
  const at = (id: string) => `${base}/${encodeURIComponent(id)}`;

  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await (fetchImpl ?? fetch)(url, { credentials: 'same-origin', ...init });
    } catch {
      throw new FileError('offline');
    }
  }

  return {
    async upload(body) {
      const res = await send(base, {
        method: 'POST',
        body,
        headers: { ...headers, 'Content-Type': body.type || 'application/octet-stream' },
      });
      if (res.status === 415) throw new FileError('type');
      if (res.status === 413) throw new FileError('size');
      const saved = (await res.json().catch(() => null)) as StoredFile | null;
      if (res.status !== 201 || !saved?.id || saved.size !== body.size) throw new FileError('failed');
      return { id: saved.id, mime: saved.mime, size: saved.size };
    },
    async read(id) {
      const res = await send(at(id), { headers });
      if (res.status === 404) return undefined;
      // A dev server without sync, or an expired sign-in, can answer with a web page instead.
      if (!res.ok || (res.headers.get('content-type') ?? '').startsWith('text/html')) throw new FileError('failed');
      return res.blob();
    },
    async trash(id) {
      const res = await send(at(id), { method: 'DELETE', headers });
      if (!res.ok) throw new FileError('failed');
    },
    url: (id) => (devUser ? `${at(id)}?as=${encodeURIComponent(devUser)}` : at(id)),
  };
}
