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
  ): Promise<T> {
    signal?.throwIfAborted();
    const send = connect();
    let step = operation.next();
    while (!step.done) {
      const responses = await send(step.value, signal);
      signal?.throwIfAborted();
      step = operation.next(responses);
    }
    return step.value;
  }

  return {
    async listThreads(view, cursor, signal) {
      const page = await run(gmail.listThreads(view, cursor), signal);
      return { ...page, threads: page.threads.map(decodeThread) };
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
