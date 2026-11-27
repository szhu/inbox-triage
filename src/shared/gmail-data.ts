import type { MailMessage, MailThread } from "./mail";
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
  messages?: GmailMessage[];
}

export interface GmailThreadList {
  threads?: GmailThread[];
  nextPageToken?: string;
}

export interface EncodedMailMessage extends Omit<MailMessage, "body"> {
  body: string | { data: string; charset: string; html: boolean };
}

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

export function summarizeThread(
  thread: GmailThread,
): Omit<MailThread, "messages"> | null {
  const messages = orderedMessages(thread);
  const first = messages[0];
  const last = messages[messages.length - 1];
  if (!thread.id || !first || !last) return null;

  const sender = header(last.payload, "from");
  const list = getMailingListInfo(
    header(first.payload, "list-post"),
    header(first.payload, "precedence"),
  );
  const senderGroup = list?.id ?? groupForSender(sender);
  const hasLabel = (label: string) =>
    messages.some((message) => message.labelIds?.includes(label));
  return {
    id: thread.id,
    subject: header(first.payload, "subject") || "(No subject)",
    sender,
    senderName: trimSenderDisplayName(senderDisplayName(sender), senderGroup),
    senderGroup,
    isMailingList: list !== null,
    listId: list?.id ?? "",
    date: messageDate(last),
    messageCount: messages.length,
    isUnread: hasLabel("UNREAD"),
    isStarred: hasLabel("STARRED"),
    archived: !hasLabel("INBOX"),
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
  userEmail: string,
  body: EncodedMailMessage["body"],
): EncodedMailMessage {
  const from = header(message.payload, "from");
  return {
    id: message.id ?? "",
    from,
    fromName: senderDisplayName(from),
    to: header(message.payload, "to"),
    cc: header(message.payload, "cc"),
    bcc: header(message.payload, "bcc"),
    date: messageDate(message),
    body,
    userEmail,
  };
}

export function labelChange(label: string, add: boolean): LabelChange {
  return add ? { addLabelIds: [label] } : { removeLabelIds: [label] };
}
