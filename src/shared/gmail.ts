import {
  labelChange,
  messageDetails,
  messagePart,
  orderedMessages,
  partCharset,
  type EncodedBody,
  type GmailThread,
  type GmailThreadList,
  type LabelChange,
} from "./gmail-data";
import type { MailView, PageCursor, ThreadDetails, ThreadRecord } from "./mail";
import { senderGroupValue, type SenderGroupCriterion } from "./senders";

export const gmailOrigin = "https://gmail.googleapis.com";
export const gmailUserPath = "/gmail/v1/users/me";
export const gmailUrl = gmailOrigin + gmailUserPath;

export interface GmailRequest {
  path: string;
  body?: LabelChange;
}

export type GmailOperation<T> = Generator<GmailRequest[], T, unknown[]>;

// An operation yields batches of Gmail requests so Apps Script can send them
// synchronously and the browser can await them.
function* request<T>(path: string, body?: LabelChange): GmailOperation<T> {
  const [value] = yield [body ? { path, body } : { path }];
  return value as T;
}

const threadPath = (id: string) => "/threads/" + encodeURIComponent(id);
const threadRequest = (id: string) => ({
  path: threadPath(id) + "?format=full",
});
const profileRequest = { path: "/profile?fields=emailAddress" };
type GmailProfile = { emailAddress: string };

export function* listThreadReferences(
  view: MailView,
  cursor: PageCursor,
  criterion?: SenderGroupCriterion,
) {
  let query = "/threads?maxResults=50";
  if (view === "inbox") query += "&labelIds=INBOX";
  if (cursor !== null) query += "&pageToken=" + encodeURIComponent(cursor);
  if (criterion) {
    const operator = criterion.by === "mailingList" ? "list" : "from";
    const value = senderGroupValue(criterion);
    const term = /^[a-z0-9_.@+-]+$/i.test(value)
      ? value
      : `"${value.replace(/["\\]/g, "\\$&")}"`;
    query += "&q=" + encodeURIComponent(`${operator}:${term}`);
  }
  const page = yield* request<GmailThreadList>(query);
  const { emailAddress: accountEmail } = yield* request<GmailProfile>(
    profileRequest.path,
  );
  const references = (page.threads ?? []).flatMap(({ id, historyId }) =>
    id ? [{ id, historyId }] : [],
  );
  return { references, nextPage: page.nextPageToken ?? null, accountEmail };
}

export function* readThreads(
  ids: string[],
): GmailOperation<ThreadRecord<EncodedBody>[]> {
  // Gmail recommends at most 50 requests per batch, so smaller batches leave headroom.
  // Batches of 50 full-thread reads have hit Gmail's concurrency limit.
  const batchSize = 20;
  const details: GmailThread[] = [];
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const requests = ids.slice(offset, offset + batchSize).map(threadRequest);
    const batch = (yield requests) as GmailThread[];
    details.push(...batch);
  }
  const threads: ThreadRecord<EncodedBody>[] = [];
  for (const detail of details) {
    const thread = yield* readThread(detail);
    if (thread) threads.push(thread);
  }
  return threads;
}

export function* getThread(
  id: string,
): GmailOperation<ThreadDetails<EncodedBody>> {
  const [thread, profile] = (yield [threadRequest(id), profileRequest]) as [
    GmailThread,
    GmailProfile,
  ];
  return {
    thread: yield* readThread(thread),
    accountEmail: profile.emailAddress,
  };
}

function* readThread(
  thread: GmailThread,
): GmailOperation<ThreadRecord<EncodedBody> | null> {
  if (!thread.id || !thread.messages?.length) return null;
  const messages = [];
  for (const message of orderedMessages(thread)) {
    const part = messagePart(message);
    let data = part?.body?.data;
    if (part?.body?.attachmentId && !data && message.id) {
      const attachment = yield* request<{ data: string }>(
        "/messages/" +
          encodeURIComponent(message.id) +
          "/attachments/" +
          encodeURIComponent(part.body.attachmentId),
      );
      data = attachment.data;
    }
    messages.push(
      messageDetails(
        message,
        data && part
          ? {
              data,
              charset: partCharset(part),
              html: part.mimeType === "text/html",
            }
          : (message.snippet ?? ""),
      ),
    );
  }
  return { threadId: thread.id, historyId: thread.historyId, messages };
}

function* modify(
  id: string,
  label: string,
  add: boolean,
): GmailOperation<void> {
  yield* request(threadPath(id) + "/modify", labelChange(label, add));
}

export function setThreadArchived(id: string, archived: boolean) {
  return modify(id, "INBOX", !archived);
}

export function setThreadStarred(id: string, starred: boolean) {
  return modify(id, "STARRED", starred);
}

export function* archiveThreads(ids: string[]) {
  if (ids.length) {
    yield ids.map((id) => ({
      path: threadPath(id) + "/modify",
      body: labelChange("INBOX", false),
    }));
  }
}

export function markThreadRead(id: string, read: boolean) {
  return modify(id, "UNREAD", !read);
}
