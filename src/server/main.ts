import {
  getMailingListInfo,
  groupForSender,
  senderDisplayName,
  trimSenderDisplayName,
} from "../shared/senders";

declare const __PAGE_HTML__: string;

export function doGet(e: GoogleAppsScript.Events.DoGet) {
  const isPwa = e.parameter.pwa === "1";
  const appUrl = ScriptApp.getService().getUrl() + (isPwa ? "?pwa=1" : "");
  const html = __PAGE_HTML__
    .replace("__BODY_CLASS__", isPwa ? "pwa" : "")
    .replace(
      "__BOOTSTRAP__",
      () =>
        "const PAGE_DATA = " +
        JSON.stringify({ appUrl }).replace(/</g, "\\u003c") +
        ";",
    );
  return HtmlService.createHtmlOutput(html)
    .setTitle("📨 Inbox Triage")
    .addMetaTag(
      "viewport",
      "width=device-width, initial-scale=1, viewport-fit=cover",
    )
    .addMetaTag("apple-mobile-web-app-capable", "yes");
}

export function listThreads(view: "inbox" | "all", start: number) {
  const query = view === "inbox" ? "in:inbox" : "-in:trash -in:spam";
  const threads = GmailApp.search(query, start, 50);
  const userEmail = Session.getActiveUser().getEmail();
  return threads.map((t) => {
    const messages = t.getMessages();
    const firstMessage = messages[0];
    const lastMessage = messages[messages.length - 1];
    const sender = lastMessage?.getFrom() ?? "";
    const listInfo = firstMessage
      ? getMailingListInfo(
          firstMessage.getHeader("List-Post"),
          firstMessage.getHeader("Precedence"),
        )
      : null;
    const senderGroup = listInfo ? listInfo.id : groupForSender(sender);
    return {
      id: t.getId(),
      subject: t.getFirstMessageSubject(),
      sender,
      senderName: trimSenderDisplayName(senderDisplayName(sender), senderGroup),
      senderGroup,
      isMailingList: listInfo !== null,
      listId: listInfo?.id ?? "",
      date: t.getLastMessageDate().toISOString(),
      messageCount: t.getMessageCount(),
      isUnread: t.isUnread(),
      isStarred: t.hasStarredMessages(),
      archived: !t.isInInbox(),
      // Already fetched above to compute sender/senderGroup, so shipping it
      // to the client too means opening this thread can skip a second
      // fetch of the same messages via getThreadMessages.
      messages: messages.map((m) => formatMessage(m, userEmail)),
    };
  });
}

export function getThreadMessages(threadId: string) {
  const thread = GmailApp.getThreadById(threadId);
  const userEmail = Session.getActiveUser().getEmail();
  return thread.getMessages().map((m) => formatMessage(m, userEmail));
}

function formatMessage(
  m: GoogleAppsScript.Gmail.GmailMessage,
  userEmail: string,
) {
  const from = m.getFrom();
  return {
    id: m.getId(),
    from,
    fromName: senderDisplayName(from),
    to: m.getTo(),
    cc: m.getCc(),
    bcc: m.getBcc(),
    date: m.getDate().toISOString(),
    body: m.getBody(),
    isUnread: m.isUnread(),
    userEmail,
  };
}

export function setThreadArchived(threadId: string, archived: boolean) {
  const thread = GmailApp.getThreadById(threadId);
  archived ? thread.moveToArchive() : thread.moveToInbox();
}

export function setThreadStarred(threadId: string, starred: boolean) {
  const messages = GmailApp.getThreadById(threadId).getMessages();
  starred ? GmailApp.starMessages(messages) : GmailApp.unstarMessages(messages);
}

export function archiveThreads(threadIds: string[]) {
  for (const id of threadIds) GmailApp.getThreadById(id).moveToArchive();
}

export function markThreadsRead(threadIds: string[], read: boolean) {
  for (const id of threadIds) {
    const thread = GmailApp.getThreadById(id);
    read ? thread.markRead() : thread.markUnread();
  }
}

export function markThreadRead(threadId: string, read: boolean) {
  const thread = GmailApp.getThreadById(threadId);
  read ? thread.markRead() : thread.markUnread();
}
