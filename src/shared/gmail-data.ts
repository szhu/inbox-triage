import type {
  MailMessage,
  MailThread,
  ThreadMessage,
  ThreadRecord,
} from "./mail";
import {
  getMailingListInfo,
  groupForSender,
  senderDisplayName,
  trimSenderDisplayName,
} from "./senders";

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name?: string; value?: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id?: string;
  labelIds?: string[];
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

export interface GmailThread {
  id?: string;
  historyId?: string;
  messages?: GmailMessage[];
}

export interface GmailThreadList {
  threads?: GmailThread[];
  nextPageToken?: string;
}

export type EncodedBody =
  string | { data: string; charset: string; html: boolean };

export type LabelChange =
  { addLabelIds: string[] } | { removeLabelIds: string[] };

function header(part: GmailPart | undefined, name: string) {
  return (
    part?.headers?.find((item) => item.name?.toLowerCase() === name)?.value ??
    ""
  );
}

function messageDate(message: GmailMessage) {
  return new Date(Number(message.internalDate) || 0).toISOString();
}

export function orderedMessages(thread: GmailThread) {
  return (thread.messages ?? [])
    .slice()
    .sort((a, b) => Number(a.internalDate ?? 0) - Number(b.internalDate ?? 0));
}

export function presentMessages(
  thread: ThreadRecord,
  accountEmail: string,
): MailMessage[] {
  return thread.messages.map(({ id, from, to, cc, bcc, date, body }) => ({
    id,
    from,
    fromName: senderDisplayName(from),
    to,
    cc,
    bcc,
    date,
    body,
    userEmail: accountEmail,
  }));
}

export function presentThread(
  thread: ThreadRecord,
  accountEmail: string,
): MailThread | null {
  const { messages } = thread;
  const first = messages[0];
  const last = messages[messages.length - 1];
  if (!first || !last) return null;

  const sender = last.from;
  const list = getMailingListInfo(first.listPost, first.precedence);
  const senderGroup = list?.id ?? groupForSender(sender);
  const hasLabel = (label: string) =>
    messages.some((message) => message.labelIds.includes(label));
  return {
    id: thread.threadId,
    subject: first.subject || "(No subject)",
    sender,
    senderName: trimSenderDisplayName(senderDisplayName(sender), senderGroup),
    senderGroup,
    isMailingList: list !== null,
    listId: list?.id ?? "",
    date: last.date,
    messageCount: messages.length,
    isUnread: hasLabel("UNREAD"),
    isStarred: hasLabel("STARRED"),
    archived: !hasLabel("INBOX"),
    messages: presentMessages(thread, accountEmail),
  };
}

function bodyPart(
  part: GmailPart | undefined,
  mime: string,
): GmailPart | undefined {
  if (
    !part ||
    part.filename ||
    /\battachment\b/i.test(header(part, "content-disposition"))
  )
    return;
  if (part.mimeType === mime && (part.body?.data || part.body?.attachmentId))
    return part;
  for (const child of part.parts ?? []) {
    const found = bodyPart(child, mime);
    if (found) return found;
  }
}

export function messagePart(message: GmailMessage) {
  return (
    bodyPart(message.payload, "text/html") ??
    bodyPart(message.payload, "text/plain")
  );
}

export function partCharset(part: GmailPart) {
  return (
    header(part, "content-type").match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
    "utf-8"
  );
}

export function messageDetails(
  message: GmailMessage,
  body: EncodedBody,
): ThreadMessage<EncodedBody> {
  const { payload } = message;
  return {
    id: message.id ?? "",
    from: header(payload, "from"),
    to: header(payload, "to"),
    cc: header(payload, "cc"),
    bcc: header(payload, "bcc"),
    subject: header(payload, "subject"),
    listPost: header(payload, "list-post"),
    precedence: header(payload, "precedence"),
    listId: header(payload, "list-id"),
    date: messageDate(message),
    labelIds: message.labelIds ?? [],
    body,
  };
}

export function labelChange(label: string, add: boolean): LabelChange {
  return add ? { addLabelIds: [label] } : { removeLabelIds: [label] };
}
