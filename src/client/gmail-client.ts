import * as gmail from "../shared/gmail";
import type { MailBackend } from "../shared/mail";
import { decodeMessages, decodeThreadPage } from "./gmail-messages";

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
    listThreads: (view, cursor, signal) =>
      run(gmail.listThreads(view, cursor), signal).then(decodeThreadPage),
    getThreadMessages: (id) =>
      run(gmail.getThreadMessages(id)).then(decodeMessages),
    setThreadArchived: (id, archived) =>
      run(gmail.setThreadArchived(id, archived)),
    setThreadStarred: (id, starred) => run(gmail.setThreadStarred(id, starred)),
    archiveThreads: (ids) => run(gmail.archiveThreads(ids)),
    markThreadRead: (id, read) => run(gmail.markThreadRead(id, read)),
  };
}
