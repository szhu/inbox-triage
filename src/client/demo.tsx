import { createRoot } from "react-dom/client";
import { presentThread } from "../shared/gmail-data";
import type { MailBackend, ThreadRecord } from "../shared/mail";
import { matchesSenderGroup } from "../shared/senders";
import { Inbox } from "./client";
import { resolveThreadRecords } from "./gmail-client";
import { demoThreadCache } from "./thread-cache";

const accountEmail = "demo@inbox.example";
const threads: ThreadRecord[] = [
  ["Library", "New evening workshops", "library.example"],
  ["Code Workshop", "Version 2.9 is ready", "code.example"],
  ["Library", "Reading room hours", "library.example"],
  [
    "Walking Club",
    "A long subject for a neighborhood walk with an optional coffee stop",
    "walking.example",
  ],
  ["Code Workshop", "November community roundup", "code.example"],
  ["Library", "October reading group picks", "library.example"],
].map(([senderName, subject, domain], index) => {
  const threadId = "demo-" + index;
  const labelIds = [];
  if (index !== 4) labelIds.push("INBOX");
  if (index < 3) labelIds.push("UNREAD");
  if (index === 1) labelIds.push("STARRED");
  return {
    threadId,
    historyId: String(index + 1),
    messages: [
      {
        id: threadId,
        from: senderName + " <news@" + domain + ">",
        to: "reader@inbox.example",
        cc: "",
        bcc: "",
        subject,
        listPost: "",
        precedence: "",
        listId: "",
        date: new Date(Date.UTC(2026, 10, 20 - index, 15)).toISOString(),
        labelIds,
        body:
          "<p><strong>" +
          subject +
          "</strong></p><p>This is a sample inbox message.</p>",
      },
    ],
  };
});
function thread(id: string) {
  const value = threads.find((item) => item.threadId === id);
  if (!value) throw new Error("Demo thread not found.");
  return value;
}

function setLabel(id: string, label: string, enabled: boolean) {
  const record = thread(id);
  for (const message of record.messages) {
    const labels = new Set(message.labelIds);
    if (enabled) labels.add(label);
    else labels.delete(label);
    message.labelIds = [...labels].sort();
  }
  record.historyId = JSON.stringify(
    record.messages.map((message) => message.labelIds),
  );
}

const mail: MailBackend = {
  gmailLinks: false,
  async listThreads(view, cursor, signal, options) {
    signal?.throwIfAborted();
    await options?.onAccount?.(accountEmail);
    signal?.throwIfAborted();
    const criterion = options?.criterion;
    const visible = threads.filter((item) => {
      const thread = presentThread(item, "");
      return (
        thread &&
        (view === "all" || !thread.archived) &&
        (!criterion || matchesSenderGroup(thread, criterion))
      );
    });
    const start = Number(cursor ?? 0);
    const end = start + 3;
    const references = visible
      .slice(start, end)
      .map(({ threadId, historyId }) => ({ id: threadId, historyId }));
    const matchingThreads = await resolveThreadRecords(
      references,
      accountEmail,
      async (ids) => structuredClone(ids.map(thread)),
      options?.getCachedThreads,
    );
    signal?.throwIfAborted();
    return {
      threads: matchingThreads,
      nextPage: end < visible.length ? String(end) : null,
      accountEmail,
    };
  },
  async getThread(id, signal) {
    signal?.throwIfAborted();
    return { thread: structuredClone(thread(id)), accountEmail };
  },
  async setThreadArchived(id, archived) {
    setLabel(id, "INBOX", !archived);
  },
  async archiveThreads(ids) {
    for (const id of ids) setLabel(id, "INBOX", false);
  },
  async markThreadRead(id, read) {
    setLabel(id, "UNREAD", !read);
  },
  async setThreadStarred(id, starred) {
    setLabel(id, "STARRED", starred);
  },
};

const mailSession = new AbortController();

function reload() {
  mailSession.abort();
  void demoThreadCache
    .clearCachedThreads()
    .finally(() => window.location.reload())
    .catch(() => {});
}

createRoot(document.getElementById("app")!).render(
  <Inbox
    mail={mail}
    mailSession={mailSession.signal}
    cache={demoThreadCache}
    reload={reload}
    senderFooter={
      <>
        <span>Demo</span>
        <button className="toggle-btn" onClick={reload}>
          Reset
        </button>
      </>
    }
  />,
);
