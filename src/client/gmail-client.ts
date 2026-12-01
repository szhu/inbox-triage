import * as gmail from "../shared/gmail";
import type { MailBackend } from "../shared/mail";
import { decodeThread } from "./gmail-messages";

export type GmailTransport = (
  requests: gmail.GmailRequest[],
  signal?: AbortSignal,
) => Promise<unknown[]>;

export function createGmailBackend(connect: () => GmailTransport): MailBackend {
  async function run<T>(
    operation: gmail.GmailOperation<T>,
    signal?: AbortSignal,
    send = connect(),
  ): Promise<T> {
    signal?.throwIfAborted();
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
      const threads = await run(
        gmail.readThreads(references.map(({ id }) => id)),
        signal,
        send,
      );
      return { accountEmail, nextPage, threads: threads.map(decodeThread) };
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
