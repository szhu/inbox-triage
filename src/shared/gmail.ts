import {
  labelChange,
  messageDetails,
  messagePart,
  orderedMessages,
  partCharset,
  summarizeThread,
  type EncodedMailMessage,
  type GmailThread,
  type GmailThreadList,
  type LabelChange,
} from "./gmail-data";
import type { MailThread, MailView, PageCursor } from "./mail";

export const gmailOrigin = "https://gmail.googleapis.com";
export const gmailUserPath = "/gmail/v1/users/me";
export const gmailUrl = gmailOrigin + gmailUserPath;

export interface GmailRequest {
  path: string;
  body?: LabelChange;
}

export type GmailOperation<T> = Generator<GmailRequest[], T, unknown[]>;
export interface EncodedThreadPage {
  threads: (Omit<MailThread, "messages"> & {
    messages: EncodedMailMessage[];
  })[];
  nextPage: PageCursor;
  accountEmail: string;
}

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

export function* listThreads(
  view: MailView,
  cursor: PageCursor,
): GmailOperation<EncodedThreadPage> {
  let query = "/threads?maxResults=50";
  if (view === "inbox") query += "&labelIds=INBOX";
  if (cursor !== null) query += "&pageToken=" + encodeURIComponent(cursor);
  const page = yield* request<GmailThreadList>(query);
  const { emailAddress: accountEmail } = yield* request<GmailProfile>(
    profileRequest.path,
  );
  const ids = (page.threads ?? []).flatMap(({ id }) => (id ? [id] : []));
  const nextPage = page.nextPageToken ?? null;
  if (ids.length === 0) return { threads: [], nextPage, accountEmail };

  // Gmail recommends at most 50 requests per batch, so smaller batches leave headroom.
  // Batches of 50 full-thread reads have hit Gmail's concurrency limit.
  const batchSize = 20;
  const details: GmailThread[] = [];
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const requests = ids.slice(offset, offset + batchSize).map(threadRequest);
    const batch = (yield requests) as GmailThread[];
    details.push(...batch);
  }
  const threads: EncodedThreadPage["threads"] = [];
  for (const detail of details) {
    const thread = summarizeThread(detail);
    if (!thread) continue;
    const messages = yield* readThreadMessages(detail, accountEmail);
    threads.push({ ...thread, messages });
  }
  return { threads, nextPage, accountEmail };
}

export function* getThreadMessages(id: string) {
  const [thread, profile] = (yield [threadRequest(id), profileRequest]) as [
    GmailThread,
    GmailProfile,
  ];
  return yield* readThreadMessages(thread, profile.emailAddress);
}

function* readThreadMessages(thread: GmailThread, userEmail: string) {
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
        userEmail,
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
  return messages;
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
