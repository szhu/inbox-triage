import type { SenderGroupCriterion } from "./senders";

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

export interface ThreadMessage<Body = string> {
  id: string;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  listPost: string;
  precedence: string;
  listId: string;
  date: string;
  labelIds: string[];
  body: Body;
}

export interface ThreadRecord<Body = string> {
  threadId: string;
  historyId?: string;
  messages: ThreadMessage<Body>[];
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

export interface ThreadPage<Body = string> {
  threads: ThreadRecord<Body>[];
  nextPage: PageCursor;
  accountEmail: string;
}

export interface ThreadDetails<Body = string> {
  thread: ThreadRecord<Body> | null;
  accountEmail: string;
}

export interface ListThreadsOptions {
  onAccount?: (accountEmail: string) => void | Promise<void>;
  criterion?: SenderGroupCriterion;
  getCachedThreads?: (
    accountEmail: string,
    threadIds: string[],
  ) => Promise<ReadonlyMap<string, ThreadRecord>>;
}

export interface ThreadReference {
  id: string;
  historyId?: string;
}

export interface MailBackend {
  gmailLinks?: false;
  listThreads(
    view: MailView,
    cursor: PageCursor,
    signal?: AbortSignal,
    options?: ListThreadsOptions,
  ): Promise<ThreadPage>;
  getThread(threadId: string, signal?: AbortSignal): Promise<ThreadDetails>;
  setThreadArchived(threadId: string, archived: boolean): Promise<void>;
  setThreadStarred(threadId: string, starred: boolean): Promise<void>;
  archiveThreads(threadIds: string[]): Promise<void>;
  markThreadRead(threadId: string, read: boolean): Promise<void>;
}
