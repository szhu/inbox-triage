import { createRoot } from "react-dom/client";
import type { MailBackend, MailThread } from "../shared/mail";
import { Inbox } from "./client";

const threads: MailThread[] = [
  ["Library", "New evening workshops", "library.example"],
  ["Code Workshop", "Version 2.9 is ready", "code.example"],
  ["Library", "Reading room hours", "library.example"],
  [
    "Walking Club",
    "A long subject for a neighborhood walk with an optional coffee stop",
    "walking.example",
  ],
  ["Code Workshop", "November community roundup", "code.example"],
].map(([senderName, subject, domain], index) => ({
  id: "demo-" + index,
  subject,
  sender: senderName + " <news@" + domain + ">",
  senderName,
  senderGroup: domain,
  isMailingList: false,
  listId: "",
  date: new Date(Date.UTC(2026, 10, 20 - index, 15)).toISOString(),
  messageCount: 1,
  isUnread: index < 3,
  isStarred: index === 1,
  archived: index === 4,
}));

function thread(id: string) {
  const value = threads.find((item) => item.id === id);
  if (!value) throw new Error("Demo thread not found.");
  return value;
}

const mail: MailBackend = {
  async listThreads(view, cursor, signal) {
    signal?.throwIfAborted();
    const visible = threads.filter((item) => view === "all" || !item.archived);
    const start = Number(cursor ?? 0);
    const end = start + 3;
    return {
      threads: visible.slice(start, end).map((item) => ({ ...item })),
      nextPage: end < visible.length ? String(end) : null,
    };
  },
  async getThreadMessages(id) {
    const { sender, senderName, date, subject } = thread(id);
    return [
      {
        id,
        from: sender,
        fromName: senderName,
        to: "reader@inbox.example",
        cc: "",
        bcc: "",
        date,
        body:
          "<p><strong>" +
          subject +
          "</strong></p><p>This is a sample inbox message.</p>",
        userEmail: "",
      },
    ];
  },
  async setThreadArchived(id, archived) {
    thread(id).archived = archived;
  },
  async archiveThreads(ids) {
    for (const id of ids) thread(id).archived = true;
  },
  async markThreadRead(id, read) {
    thread(id).isUnread = !read;
  },
  async setThreadStarred(id, starred) {
    thread(id).isStarred = starred;
  },
};

function reload() {
  window.location.reload();
}

createRoot(document.getElementById("app")!).render(
  <Inbox
    mail={mail}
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
