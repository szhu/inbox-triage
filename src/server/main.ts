declare const __PAGE_HTML__: string;

function doGet(e: GoogleAppsScript.Events.DoGet) {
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

function listThreads(view: "inbox" | "all", start: number) {
  const query = view === "inbox" ? "in:inbox" : "-in:trash -in:spam";
  const threads = GmailApp.search(query, start, 50);
  const userEmail = Session.getActiveUser().getEmail();
  return threads.map((t) => {
    const messages = t.getMessages();
    const firstMessage = messages[0];
    const lastMessage = messages[messages.length - 1];
    const sender = lastMessage?.getFrom() ?? "";
    const listInfo = getMailingListInfo(firstMessage);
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

// A thread is a real mailing list (not a marketing/newsletter blast) when
// its message carries both List-Post (RFC 2369 -- "you can reply to this
// list", which one-way marketing sends never set, even when they set
// List-Id for their own segmentation purposes) and Precedence: list.
// Returns the list's own address (parsed from List-Post's mailto: link,
// since that's guaranteed present once we've confirmed it's a list) as a
// stable identifier that's consistent across senders of the same list.
function getMailingListInfo(message: GoogleAppsScript.Gmail.GmailMessage) {
  const listPost = message.getHeader("List-Post");
  const precedence = message.getHeader("Precedence");
  if (!listPost || precedence.toLowerCase() !== "list") return null;
  const match = listPost.match(/<mailto:([^>]+)>/i);
  return match ? { id: match[1].toLowerCase() } : null;
}

// The display name portion of a "Name <addr>" sender, or "" if there is none
// (including when the "name" is just the address again, e.g. "a@b.com <a@b.com>").
function senderDisplayName(sender: string): string {
  const match = sender.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
  if (!match) return "";
  const [, name, address] = match;
  return name.trim().toLowerCase() === address.trim().toLowerCase()
    ? ""
    : name.trim();
}

// Strips a leading "Team" or trailing "Notification(s)"/"Receipts" from a
// display name, unless that word is also part of the sender's own domain
// (e.g. keep "Team Headway" since its group is headway.co, not headway.com).
function trimSenderDisplayName(name: string, senderGroup: string): string {
  const match = name.match(/^(team)\s+|\s+(notifications?|receipts)$/i);
  if (!match) return name;
  const word = (match[1] ?? match[2]).toLowerCase();
  if (senderGroup.toLowerCase().includes(word)) return name;
  return (
    name.slice(0, match.index) + name.slice(match.index! + match[0].length)
  );
}

// Groups a sender by organization: a public email address (gmail.com, etc.)
// groups by its full address; anything else groups by "suffix + one label",
// e.g. hello@x.y.example.com -> example.com, hello@x.y.example.co.uk -> example.co.uk.
function groupForSender(sender: string): string {
  const bracketed = sender.match(/<([^>]+)>/);
  const address = (bracketed ? bracketed[1] : sender).trim().toLowerCase();
  const domain = address.split("@")[1];
  if (!domain) return address;
  if (PUBLIC_EMAIL_PROVIDERS.has(domain)) return address;

  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (PUBLIC_SUFFIXES.has(labels.slice(i + 1).join("."))) {
      return labels.slice(i).join(".");
    }
  }
  return domain;
}

function getThreadMessages(threadId: string) {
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

function setThreadArchived(threadId: string, archived: boolean) {
  const thread = GmailApp.getThreadById(threadId);
  archived ? thread.moveToArchive() : thread.moveToInbox();
}

function setThreadStarred(threadId: string, starred: boolean) {
  const messages = GmailApp.getThreadById(threadId).getMessages();
  starred ? GmailApp.starMessages(messages) : GmailApp.unstarMessages(messages);
}

function archiveThreads(threadIds: string[]) {
  for (const id of threadIds) GmailApp.getThreadById(id).moveToArchive();
}

function markThreadsRead(threadIds: string[], read: boolean) {
  for (const id of threadIds) {
    const thread = GmailApp.getThreadById(id);
    read ? thread.markRead() : thread.markUnread();
  }
}

function markThreadRead(threadId: string, read: boolean) {
  const thread = GmailApp.getThreadById(threadId);
  read ? thread.markRead() : thread.markUnread();
}
