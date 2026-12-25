/**
 * A small in-memory stand-in for the Appwrite REST API, used only by tests.
 *
 * It supports listing and reading documents with equal filters, plain writes, and database
 * transactions with unique-index conflicts, so route tests can check that several writes are
 * saved together or not at all. It never touches the network or real data.
 */
export type Doc = Record<string, unknown>;

type Operation = { action: "create" | "update" | "delete"; collectionId: string; documentId: string; data?: Doc };

export interface FakeAppwrite {
  /** Documents by collection id, then document id. */
  store: Map<string, Map<string, Doc>>;
  /** Every operation that was committed inside a transaction, in order. */
  committed: Array<{ collection: string; action: string; id: string; data: Doc }>;
  /** Writes made outside a transaction, as "collection:METHOD". */
  outsideWrites: string[];
  /** When set, the next commits fail with this status and change nothing. */
  failCommitWith: number | null;
  /** Collections whose plain creates fail with 503. */
  failCreateIn: Set<string>;
  /** When true, every read fails with 503. */
  failReads: boolean;
  /** Attribute sets that must be unique per collection. */
  uniques: Record<string, string[][]>;
  /** Every query string seen on list calls, as parsed JSON. */
  listQueries: Array<{ collection: string; queries: Array<Record<string, unknown>> }>;
  seed(collection: string, document: Doc): void;
  get(collection: string, id: string): Doc | undefined;
  list(collection: string): Doc[];
  install(): () => void;
}

export function createFakeAppwrite(): FakeAppwrite {
  const fake: FakeAppwrite = {
    store: new Map(),
    committed: [],
    outsideWrites: [],
    failCommitWith: null,
    failCreateIn: new Set(),
    failReads: false,
    uniques: {},
    listQueries: [],
    seed(collection, document) {
      const id = String(document.$id);
      if (!fake.store.has(collection)) fake.store.set(collection, new Map());
      fake.store.get(collection)!.set(id, { ...document });
    },
    get(collection, id) {
      return fake.store.get(collection)?.get(id);
    },
    list(collection) {
      return [...(fake.store.get(collection)?.values() ?? [])];
    },
    install() {
      const original = globalThis.fetch;
      let staged: Operation[] = [];

      const reply = (body: unknown, status = 200) => Response.json(body, { status });

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const path = url.pathname;
        const method = init?.method ?? "GET";
        const collection = path.split("/collections/")[1]?.split("/")[0] ?? "";

        if (path.endsWith("/databases/transactions") && method === "POST") {
          return reply({ $id: "fake-transaction" }, 201);
        }
        if (path.endsWith("/databases/transactions/fake-transaction/operations")) {
          staged = (JSON.parse(String(init?.body)) as { operations: Operation[] }).operations;
          return reply({ operations: staged });
        }
        if (path.endsWith("/databases/transactions/fake-transaction") && method === "PATCH") {
          const body = JSON.parse(String(init?.body)) as { commit?: boolean };
          const operations = staged;
          staged = [];
          if (!body.commit) return reply({ $id: "fake-transaction" });
          if (fake.failCommitWith) return reply({ message: "Synthetic commit failure" }, fake.failCommitWith);

          // Work on a copy so a conflict applies nothing.
          const copy = new Map([...fake.store].map(([name, docs]) => [name, new Map(docs)]));
          const applied: typeof fake.committed = [];
          for (const operation of operations) {
            const docs = copy.get(operation.collectionId) ?? new Map<string, Doc>();
            copy.set(operation.collectionId, docs);
            if (operation.action === "create") {
              const next: Doc = { $id: operation.documentId, ...(operation.data ?? {}) };
              for (const attributes of fake.uniques[operation.collectionId] ?? []) {
                const clash = [...docs.values()].some((existing) => attributes.every((key) => existing[key] === next[key]));
                if (clash) return reply({ message: "Synthetic unique index conflict" }, 409);
              }
              docs.set(operation.documentId, next);
            } else if (operation.action === "update") {
              const existing = docs.get(operation.documentId);
              if (!existing) return reply({ message: "Document not found" }, 404);
              docs.set(operation.documentId, { ...existing, ...(operation.data ?? {}) });
            } else {
              docs.delete(operation.documentId);
            }
            applied.push({ collection: operation.collectionId, action: operation.action, id: operation.documentId, data: operation.data ?? {} });
          }
          fake.store = copy;
          fake.committed.push(...applied);
          return reply({ $id: "fake-transaction" });
        }

        if (method === "POST" && path.endsWith("/documents")) {
          fake.outsideWrites.push(`${collection}:POST`);
          if (fake.failCreateIn.has(collection)) return reply({ message: "Synthetic create failure" }, 503);
          const body = JSON.parse(String(init?.body)) as { documentId: string; data: Doc };
          fake.seed(collection, { $id: body.documentId, ...body.data });
          return reply({ $id: body.documentId, ...body.data }, 201);
        }
        if (method === "PATCH" || method === "DELETE") {
          fake.outsideWrites.push(`${collection}:${method}`);
          return reply({ $id: "synthetic" });
        }

        if (fake.failReads) return reply({ message: "Synthetic read failure detail" }, 503);

        if (path.includes("/documents/")) {
          const id = decodeURIComponent(path.split("/documents/")[1]);
          const found = fake.get(collection, id);
          return found ? reply(found) : reply({ message: "Document not found" }, 404);
        }

        const queries = url.searchParams.getAll("queries[]").map((query) => JSON.parse(query) as Record<string, unknown>);
        fake.listQueries.push({ collection, queries });
        let documents = fake.list(collection);
        for (const query of queries) {
          if (query.method === "equal") {
            const attribute = String(query.attribute);
            const values = (query.values as unknown[]) ?? [];
            documents = documents.filter((document) => values.includes(document[attribute]));
          }
        }
        const limit = queries.find((query) => query.method === "limit")?.values as number[] | undefined;
        if (limit) documents = documents.slice(0, limit[0]);
        return reply({ total: documents.length, documents });
      }) as typeof fetch;

      return () => {
        globalThis.fetch = original;
      };
    },
  };
  return fake;
}

/** Replaces the Clerk server module and the role lookup for one test, and returns a restore function. */
export function mockSignIn(state: { userId: string | null; role: string; authThrows?: boolean }): () => void {
  const clerkPath = require.resolve("@clerk/nextjs/server");
  const rolePath = require.resolve("@/lib/role-lookup");
  const originalClerk = require.cache[clerkPath];
  const originalRole = require.cache[rolePath];
  require.cache[clerkPath] = {
    exports: {
      auth: async () => {
        if (state.authThrows) throw new Error("synthetic sign-in outage");
        return { userId: state.userId };
      },
      currentUser: async () => ({ id: state.userId }),
    },
  } as NodeModule;
  require.cache[rolePath] = { exports: { getUserRole: async () => state.role } } as NodeModule;
  return () => {
    if (originalClerk) require.cache[clerkPath] = originalClerk;
    else delete require.cache[clerkPath];
    if (originalRole) require.cache[rolePath] = originalRole;
    else delete require.cache[rolePath];
  };
}
