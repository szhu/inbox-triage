import * as gmail from "../shared/gmail";
import type {
  ListThreadsOptions,
  MailBackend,
  ThreadRecord,
  ThreadReference,
} from "../shared/mail";
import { decodeThread } from "./gmail-messages";

export type GmailTransport = (
  requests: gmail.GmailRequest[],
  signal?: AbortSignal,
) => Promise<unknown[]>;

export async function resolveThreadRecords(
  references: ThreadReference[],
  accountEmail: string,
  load: (ids: string[]) => Promise<ThreadRecord[]>,
  getCachedThreads?: ListThreadsOptions["getCachedThreads"],
): Promise<ThreadRecord[]> {
  if (!references.length) return [];
  const cached = await getCachedThreads?.(
    accountEmail,
    references.map(({ id }) => id),
  );
  const records = new Map<string, ThreadRecord>();
  const missing: string[] = [];
  for (const { id, historyId } of references) {
    const thread = cached?.get(id);
    if (
      thread &&
      typeof historyId === "string" &&
      historyId &&
      historyId === thread.historyId
    )
      records.set(id, thread);
    else missing.push(id);
  }
  if (missing.length) {
    for (const thread of await load(missing))
      records.set(thread.threadId, thread);
  }
  return references.flatMap(({ id }) => {
    const thread = records.get(id);
    return thread ? [thread] : [];
  });
}

export function createGmailBackend(connect: () => GmailTransport): MailBackend {
  async function run<T>(
    operation: gmail.GmailOperation<T>,
    signal?: AbortSignal,
    transport?: GmailTransport,
  ): Promise<T> {
    signal?.throwIfAborted();
    const send = transport ?? connect();
    let step = operation.next();
    while (!step.done) {
      const responses = await send(step.value, signal);
      signal?.throwIfAborted();
      step = operation.next(responses);
    }
    return step.value;
  }

  return {
    async listThreads(view, cursor, signal, options) {
      signal?.throwIfAborted();
      const send = connect();
      const { references, accountEmail, nextPage } = await run(
        gmail.listThreadReferences(view, cursor, options?.criterion),
        signal,
        send,
      );
      if (!accountEmail) throw new Error("Gmail did not identify the mailbox.");
      await options?.onAccount?.(accountEmail);
      const threads = await resolveThreadRecords(
        references,
        accountEmail,
        (ids) =>
          run(gmail.readThreads(ids), signal, send).then((records) =>
            records.map(decodeThread),
          ),
        options?.getCachedThreads,
      );
      signal?.throwIfAborted();
      return { accountEmail, nextPage, threads };
    },
    async getThread(id, signal) {
      const result = await run(gmail.getThread(id), signal);
      return {
        ...result,
        thread: result.thread && decodeThread(result.thread),
      };
    },
    setThreadArchived: (id, archived) =>
      run(gmail.setThreadArchived(id, archived)),
    setThreadStarred: (id, starred) => run(gmail.setThreadStarred(id, starred)),
    archiveThreads: (ids) => run(gmail.archiveThreads(ids)),
    markThreadRead: (id, read) => run(gmail.markThreadRead(id, read)),
  };
}
