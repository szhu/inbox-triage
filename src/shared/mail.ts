export type MailView = "inbox" | "all";
export type PageCursor = string | null;

export interface MailMessage {
  id: string;
  from: string;
  fromName: string;
  to: string;
  cc: string;
  bcc: string;
  date: string;
  body: string;
  userEmail: string;
}

export interface MailThread {
  id: string;
  subject: string;
  sender: string;
  senderName: string;
  senderGroup: string;
  isMailingList: boolean;
  listId: string;
  date: string;
  messageCount: number;
  isUnread: boolean;
  isStarred: boolean;
  archived: boolean;
  messages?: MailMessage[];
}

export interface ThreadPage {
  threads: MailThread[];
  nextPage: PageCursor;
  accountEmail?: string;
}

export interface MailBackend {
  listThreads(
    view: MailView,
    cursor: PageCursor,
    signal?: AbortSignal,
  ): Promise<ThreadPage>;
  getThreadMessages(threadId: string): Promise<MailMessage[]>;
  setThreadArchived(threadId: string, archived: boolean): Promise<void>;
  setThreadStarred(threadId: string, starred: boolean): Promise<void>;
  archiveThreads(threadIds: string[]): Promise<void>;
  markThreadRead(threadId: string, read: boolean): Promise<void>;
}
