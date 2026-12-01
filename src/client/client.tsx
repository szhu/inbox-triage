import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { presentMessages, presentThread } from "../shared/gmail-data";
import type {
  MailBackend,
  MailMessage,
  MailThread,
  MailView,
  PageCursor,
  ThreadPage,
} from "../shared/mail";
import { groupThreads, type SenderGroup } from "../shared/senders";
import { sanitizeHtmlToString } from "./sanitizeHtml";

interface InboxProps {
  mail: MailBackend;
  mailAvailable?: boolean;
  reload: () => void;
  senderFooter?: React.ReactNode;
}

function runCancelable<T>(
  request: Promise<T>,
  signal: AbortSignal,
  onSuccess: (result: T) => void,
  onError: (error: Error) => void,
) {
  void request.then(
    (result) => {
      if (!signal.aborted) onSuccess(result);
    },
    (error) => {
      if (!signal.aborted) onError(error);
    },
  );
}

const ICONS = {
  archive:
    '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="3" fill="none" stroke="currentColor"/><path d="M3 6h10v7H3z" fill="none" stroke="currentColor"/><path d="M6.5 8.5h3M8 8.5v3M6.5 10l1.5 1.5L9.5 10" fill="none" stroke="currentColor"/></svg>',
  unarchive:
    '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="3" fill="none" stroke="currentColor"/><path d="M3 6h10v7H3z" fill="currentColor"/><path d="M6.5 11.5h3M8 11.5v-3M6.5 10l1.5-1.5L9.5 10" fill="none" stroke="white"/></svg>',
  unread:
    '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4" fill="currentColor"/></svg>',
  read: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4" fill="none" stroke="currentColor"/></svg>',
  refresh:
    '<svg viewBox="0 0 16 16"><path d="M3 8a5 5 0 0 1 8.5-3.5M13 8a5 5 0 0 1-8.5 3.5" fill="none" stroke="currentColor"/><path d="M11 2v3h-3M5 14v-3h3" fill="none" stroke="currentColor"/></svg>',
  star: '<svg viewBox="0 0 16 16"><path d="M8 2l1.8 3.9 4.2.5-3.1 3 .8 4.3L8 11.6 4.3 13.7l.8-4.3-3.1-3 4.2-.5z" fill="currentColor"/></svg>',
  unstar:
    '<svg viewBox="0 0 16 16"><path d="M8 2l1.8 3.9 4.2.5-3.1 3 .8 4.3L8 11.6 4.3 13.7l.8-4.3-3.1-3 4.2-.5z" fill="none" stroke="currentColor"/></svg>',
  checked:
    '<svg viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  unchecked:
    '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor"/></svg>',
  indeterminate:
    '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor"/><path d="M5 8h6" stroke="currentColor" stroke-width="2"/></svg>',
};

interface AppState {
  mail: MailBackend;
  mailAvailable: boolean;
  canChangeMail: boolean;
  allThreads: MailThread[];
  senderGroups: SenderGroup[];
  setAllThreads: React.Dispatch<React.SetStateAction<MailThread[]>>;
  nextPage: PageCursor;
  setNextPage: (value: PageCursor) => void;
  fetchThreadMessages: (id: string) => Promise<MailMessage[]>;
  presentPage: (page: ThreadPage) => MailThread[];
  loadingMore: boolean;
  setLoadingMore: (value: boolean) => void;
  refreshing: boolean;
  selectedGroup: string | null;
  setSelectedGroup: (group: string | null) => void;
  openThreadId: string | null;
  setOpenThreadId: (threadId: string | null) => void;
  refresh: () => void;
  markReadOnOpen: boolean | null;
  setMarkReadOnOpen: (value: boolean) => void;
  view: MailView;
  setView: (view: MailView) => void;
  // Gives refresh and Load more a fresh signal so the inbox can discard
  // results from an older list request.
  startThreadListFetch: () => AbortSignal;
}

const AppContext = createContext<AppState | null>(null);

function useAppContext(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppContext used outside AppProvider");
  return ctx;
}

function AppProvider({
  children,
  mail,
  mailAvailable,
}: {
  children: React.ReactNode;
  mail: MailBackend;
  mailAvailable: boolean;
}) {
  const [allThreads, setAllThreads] = useState<MailThread[]>([]);
  const senderGroups = useMemo(() => groupThreads(allThreads), [allThreads]);
  const [nextPage, setNextPage] = useState<PageCursor>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [mailReady, setMailReady] = useState(false);
  const lastMailbox = useRef<string | undefined>(undefined);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [markReadOnOpen, setMarkReadOnOpen] = useState<boolean | null>(null);
  const [view, setView] = useState<MailView>("inbox");
  const threadListAbortController = useRef(new AbortController());

  const startThreadListFetch = useCallback(() => {
    threadListAbortController.current.abort();
    threadListAbortController.current = new AbortController();
    // An aborted Load more request leaves its loading flag for this call to clear.
    setLoadingMore(false);
    return threadListAbortController.current.signal;
  }, []);

  const messageCache = useRef(
    new Map<string, Promise<MailMessage[]>>(),
  ).current;
  const presentPage = useCallback(
    (page: ThreadPage) => {
      const userEmail = mail.gmailLinks === false ? "" : page.accountEmail;
      const threads = page.threads.flatMap((record) => {
        const thread = presentThread(record, userEmail);
        return thread ? [thread] : [];
      });
      for (const { id, messages } of threads) {
        if (messages) messageCache.set(id, Promise.resolve(messages));
      }
      return threads;
    },
    [mail.gmailLinks, messageCache],
  );
  const fetchThreadMessages = useCallback(
    (id: string) => {
      const cached = messageCache.get(id);
      if (cached) return cached;
      const request = mail
        .getThread(id)
        .then(({ thread, accountEmail }) =>
          thread
            ? presentMessages(
                thread,
                mail.gmailLinks === false ? "" : accountEmail,
              )
            : [],
        )
        .catch((error: unknown) => {
          if (messageCache.get(id) === request) messageCache.delete(id);
          throw error;
        });
      messageCache.set(id, request);
      return request;
    },
    [mail, messageCache],
  );

  const refresh = useCallback(() => {
    if (!mailAvailable) {
      setMailReady(false);
      setRefreshing(false);
      setLoadingMore(false);
      return;
    }
    const signal = startThreadListFetch();
    setNextPage(null);
    setRefreshing(true);
    runCancelable(
      mail.listThreads(view, null, signal),
      signal,
      (page) => {
        const { nextPage, accountEmail } = page;
        if (lastMailbox.current && lastMailbox.current !== accountEmail) {
          messageCache.clear();
          setSelectedGroup(null);
          setOpenThreadId(null);
        }
        lastMailbox.current = accountEmail;
        setMailReady(true);
        setRefreshing(false);
        setAllThreads(presentPage(page));
        setNextPage(nextPage);
      },
      (error: Error) => {
        setRefreshing(false);
        fail(error);
      },
    );
  }, [
    mail,
    mailAvailable,
    view,
    startThreadListFetch,
    presentPage,
    messageCache,
  ]);

  useEffect(() => {
    refresh();
    return () => threadListAbortController.current.abort();
  }, [refresh]);

  return (
    <AppContext.Provider
      value={{
        mail,
        mailAvailable,
        canChangeMail: mailAvailable && mailReady,
        allThreads,
        senderGroups,
        setAllThreads,
        nextPage,
        setNextPage,
        fetchThreadMessages,
        presentPage,
        loadingMore,
        setLoadingMore,
        refreshing,
        selectedGroup,
        setSelectedGroup,
        openThreadId,
        setOpenThreadId,
        refresh,
        markReadOnOpen,
        setMarkReadOnOpen,
        view,
        setView,
        startThreadListFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

// Shows who sent the most recent thread in the group, plus how many other
// distinct people/senders have also sent one -- e.g. "Aria Kovalovich +2"
// -- rather than an arbitrary single name, since a sender group commonly
// bundles several distinct senders (a mailing list's many posters, or a
// domain like google.com covering several different Google products/teams).
// The "+N" part is returned separately so it can be styled less prominently
// than the name itself.
function senderGroupSummary(threads: MailThread[]): {
  name: string;
  othersCount: number;
} {
  const byRecency = [...threads].sort((a, b) => b.date.localeCompare(a.date));
  // Prefer the most recent thread that actually has a display name over a
  // merely-more-recent one that doesn't, so the headline name isn't a raw,
  // hard-to-read address like "noreply-apps-scripts-notifications@google.com"
  // just because it happens to be the latest.
  const mostRecent = byRecency.find((t) => t.senderName) ?? byRecency[0];
  const recentName = mostRecent.senderName || mostRecent.sender;
  const names = threads.map((t) => t.senderName || t.sender);
  const others = new Set(names.filter((n) => n !== recentName));

  // --- Shared-phrase override (remove this block to revert to always
  // showing "<most recent sender> +N others") ---
  // When every sender's display name shares a contiguous phrase (e.g.
  // "American Airlines AAdvantage" and "American Airlines Cargo" both start
  // with "American Airlines"), that phrase alone is a better headline than
  // any one sender's name plus a "+N" -- it's the actual reason these are
  // grouped together, not an arbitrary pick.
  const wordsOf = (name: string) => name.split(/\s+/).filter(Boolean);
  const containsWordSequence = (haystack: string[], needle: string[]) => {
    for (let i = 0; i <= haystack.length - needle.length; i++) {
      if (
        needle.every(
          (word, j) => haystack[i + j].toLowerCase() === word.toLowerCase(),
        )
      ) {
        return true;
      }
    }
    return false;
  };
  if (names.length > 0) {
    const firstWords = wordsOf(names[0]);
    const otherWordLists = names.slice(1).map(wordsOf);
    let sharedPhrase = "";
    // Try every contiguous span of the first name's words, longest first, and
    // keep the longest one that's present in every other name too.
    for (let len = firstWords.length; len >= 1 && !sharedPhrase; len--) {
      for (let start = 0; start + len <= firstWords.length; start++) {
        const span = firstWords.slice(start, start + len);
        if (
          otherWordLists.every((words) => containsWordSequence(words, span))
        ) {
          sharedPhrase = span.join(" ");
          break;
        }
      }
    }
    if (sharedPhrase) {
      return { name: sharedPhrase, othersCount: 0 };
    }
  }
  // --- end shared-phrase override ---

  return { name: recentName, othersCount: others.size };
}

// Set right before navigating away (e.g. the double-click reload), so
// fail() can ignore errors from requests the navigation aborted in flight
// instead of alerting on a spurious error the user didn't cause.
let navigatingAway = false;

function fail(error: Error) {
  if (navigatingAway || error?.name === "AbortError") return;
  alert(
    "Error: " +
      (error instanceof Error ? error.message : JSON.stringify(error)),
  );
}

function IconButton({
  icon,
  title,
  onClick,
  pending,
  disabled,
}: {
  icon: keyof typeof ICONS;
  title: string;
  onClick: (e: React.MouseEvent) => void;
  pending?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      className={"icon-btn" + (pending ? " pending" : "")}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      dangerouslySetInnerHTML={{ __html: ICONS[icon] }}
    />
  );
}

export function InboxFrame({
  reload,
  toolbar,
  children,
}: {
  reload: () => void;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <div id="topbar">
        <h1
          id="app-title"
          onDoubleClick={() => {
            navigatingAway = true;
            document.body.style.opacity = "0";
            reload();
          }}
        >
          Inbox Triage
        </h1>
        {toolbar}
      </div>
      <div id="body">{children}</div>
    </>
  );
}

function Toolbar() {
  const {
    mailAvailable,
    refreshing,
    loadingMore,
    refresh,
    markReadOnOpen,
    setMarkReadOnOpen,
    view,
    setView,
  } = useAppContext();
  const markReadIcon =
    markReadOnOpen === null
      ? "indeterminate"
      : markReadOnOpen
        ? "checked"
        : "unchecked";
  return (
    <>
      <div className="view-switch">
        <button
          className={"view-switch-option" + (view === "inbox" ? " on" : "")}
          disabled={!mailAvailable}
          onClick={() => setView("inbox")}
        >
          Inbox
        </button>
        <button
          className={"view-switch-option" + (view === "all" ? " on" : "")}
          disabled={!mailAvailable}
          onClick={() => setView("all")}
        >
          All
        </button>
      </div>
      <button
        className="toggle-btn"
        disabled={!mailAvailable}
        aria-label="Mark unread threads as read when opened"
        aria-pressed={markReadOnOpen ?? "mixed"}
        onClick={() => setMarkReadOnOpen(!markReadOnOpen)}
      >
        <span
          className="toggle-btn-icon"
          dangerouslySetInnerHTML={{ __html: ICONS[markReadIcon] }}
        />
        Mark Read
      </button>
      <IconButton
        icon="refresh"
        title="Refresh"
        disabled={!mailAvailable}
        pending={refreshing || loadingMore}
        onClick={refresh}
      />
    </>
  );
}

function SenderRow({
  group,
  threads,
}: {
  group: string;
  threads: MailThread[];
}) {
  const {
    selectedGroup,
    setSelectedGroup,
    openThreadId,
    setOpenThreadId,
    setAllThreads,
    mail,
    canChangeMail,
  } = useAppContext();
  const [pending, setPending] = useState(false);
  const unread = threads.filter((t) => t.isUnread).length;
  const isMailingList = threads.some((t) => t.isMailingList);
  const secondLine = isMailingList ? threads[0].listId : group;
  const { name, othersCount } = senderGroupSummary(threads);
  const archived = threads.every((t) => t.archived);

  function archiveSender() {
    const toArchive = threads.filter((t) => !t.archived);
    setPending(true);
    void mail
      .archiveThreads(toArchive.map((t) => t.id))
      .catch(fail)
      .finally(() => setPending(false));
    const toArchiveIds = new Set(toArchive.map((t) => t.id));
    setAllThreads((all) =>
      all.map((t) => (toArchiveIds.has(t.id) ? { ...t, archived: true } : t)),
    );
  }

  return (
    <div
      className={
        "sender-row" +
        (selectedGroup === group ? " selected" : "") +
        (archived ? " archived" : "")
      }
      onClick={() => {
        setSelectedGroup(group);
        // A sender with just one thread has nothing to pick between -- open
        // it immediately instead of making that a required extra click.
        // Otherwise, close whatever was open if it's not one of this
        // sender's threads, so switching senders doesn't leave a stale
        // thread's messages rendered under the new sender's rows.
        setOpenThreadId(
          threads.length === 1
            ? threads[0].id
            : threads.some((t) => t.id === openThreadId)
              ? openThreadId
              : null,
        );
      }}
    >
      <span className="sender-text">
        <span className="sender-display-name">
          {name || group}
          {othersCount ? (
            <span className="sender-others-count"> +{othersCount}</span>
          ) : (
            ""
          )}
        </span>
        <span className="sender-name">{secondLine}</span>
      </span>
      <span className="unread-count">{unread ? String(unread) : ""}</span>
      <IconButton
        icon="archive"
        title="Archive all"
        disabled={!canChangeMail}
        pending={pending}
        onClick={archiveSender}
      />
    </div>
  );
}

function SenderList() {
  const {
    allThreads,
    senderGroups,
    selectedGroup,
    setSelectedGroup,
    fetchThreadMessages,
  } = useAppContext();
  const groupIds = senderGroups.map((group) => group.id);

  useEffect(() => {
    if (selectedGroup && groupIds.includes(selectedGroup)) return;
    if (groupIds.length > 0) setSelectedGroup(groupIds[0]);
  }, [groupIds.join(",")]);

  useEffect(() => {
    if (!selectedGroup) return;
    let active = true;
    const prefetch = async () => {
      for (const thread of allThreads) {
        if (!active) break;
        if (thread.senderGroup === selectedGroup)
          await fetchThreadMessages(thread.id);
      }
    };
    // An on-demand open can retry if a background request fails.
    void prefetch().catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedGroup, allThreads, fetchThreadMessages]);

  return (
    <div id="senders">
      {senderGroups.map(({ id, threads }) => (
        <SenderRow key={id} group={id} threads={threads} />
      ))}
      <LoadMoreThreads />
    </div>
  );
}

function Row({ t }: { t: MailThread }) {
  const {
    selectedGroup,
    openThreadId,
    setOpenThreadId,
    setAllThreads,
    markReadOnOpen,
    setMarkReadOnOpen,
    mail,
    canChangeMail,
  } = useAppContext();
  const [pendingAction, setPendingAction] = useState<
    "archive" | "read" | "star" | null
  >(null);
  const isOpen = openThreadId === t.id;
  const hidden = selectedGroup !== null && t.senderGroup !== selectedGroup;

  function archiveOne() {
    const nowArchived = !t.archived;
    setPendingAction("archive");
    void mail
      .setThreadArchived(t.id, nowArchived)
      .catch(fail)
      .finally(() => setPendingAction(null));
    setAllThreads((all) =>
      all.map((row) =>
        row.id === t.id ? { ...row, archived: nowArchived } : row,
      ),
    );
  }

  function toggleThreadRead() {
    const nowRead = t.isUnread;
    setPendingAction("read");
    void mail
      .markThreadRead(t.id, nowRead)
      .catch(fail)
      .finally(() => setPendingAction(null));
    setAllThreads((all) =>
      all.map((row) =>
        row.id === t.id ? { ...row, isUnread: !nowRead } : row,
      ),
    );
  }

  function markReadAfterOpen() {
    if (!canChangeMail || !t.isUnread || markReadOnOpen === false) return;
    if (markReadOnOpen === null) {
      const enabled = window.confirm(
        "Automatically mark unread threads as read when you open them for this session?",
      );
      setMarkReadOnOpen(enabled);
      if (!enabled) return;
    }

    void mail.markThreadRead(t.id, true).catch(fail);
    setAllThreads((all) =>
      all.map((row) => (row.id === t.id ? { ...row, isUnread: false } : row)),
    );
  }

  function toggleThreadStarred() {
    const nowStarred = !t.isStarred;
    setPendingAction("star");
    void mail
      .setThreadStarred(t.id, nowStarred)
      .catch(fail)
      .finally(() => setPendingAction(null));
    setAllThreads((all) =>
      all.map((row) =>
        row.id === t.id ? { ...row, isStarred: nowStarred } : row,
      ),
    );
  }

  return (
    <>
      <div
        className={
          "row" +
          (hidden ? " hidden-row" : "") +
          (t.archived ? " archived" : "") +
          (isOpen ? " open" : "")
        }
        data-sender-group={t.senderGroup}
        data-thread-id={t.id}
        onClick={() => setOpenThreadId(isOpen ? null : t.id)}
      >
        <span className="cell subject">{t.subject}</span>
        <span className="cell date">
          {new Date(t.date).toLocaleDateString(undefined, {
            month: "numeric",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
        <span className="cell count">{String(t.messageCount)}</span>
        <span className="cell actions">
          <IconButton
            icon={t.archived ? "unarchive" : "archive"}
            title="Archive"
            disabled={!canChangeMail}
            pending={pendingAction === "archive"}
            onClick={archiveOne}
          />
          <IconButton
            icon={t.isUnread ? "unread" : "read"}
            title="Toggle read"
            disabled={!canChangeMail}
            pending={pendingAction === "read"}
            onClick={toggleThreadRead}
          />
          <IconButton
            icon={t.isStarred ? "star" : "unstar"}
            title="Toggle star"
            disabled={!canChangeMail}
            pending={pendingAction === "star"}
            onClick={toggleThreadStarred}
          />
        </span>
      </div>
      {isOpen ? (
        <Messages threadId={t.id} onLoaded={markReadAfterOpen} />
      ) : null}
    </>
  );
}

function LoadMoreThreads() {
  const {
    nextPage,
    loadingMore,
    setLoadingMore,
    setAllThreads,
    setNextPage,
    mail,
    canChangeMail,
    view,
    startThreadListFetch,
    presentPage,
  } = useAppContext();

  const loadMore = useCallback(() => {
    if (!canChangeMail || loadingMore || nextPage === null) return;
    const signal = startThreadListFetch();
    setLoadingMore(true);
    runCancelable(
      mail.listThreads(view, nextPage, signal),
      signal,
      (page) => {
        setLoadingMore(false);
        const threads = presentPage(page);
        setNextPage(page.nextPage);
        setAllThreads((all) => {
          const seen = new Set(all.map((t) => t.id));
          return all.concat(threads.filter((t) => !seen.has(t.id)));
        });
      },
      (error: Error) => {
        setLoadingMore(false);
        fail(error);
      },
    );
  }, [
    canChangeMail,
    loadingMore,
    nextPage,
    mail,
    setNextPage,
    view,
    startThreadListFetch,
    presentPage,
  ]);

  return nextPage === null ? null : (
    <button
      type="button"
      className="load-more-btn"
      onClick={loadMore}
      disabled={!canChangeMail || loadingMore}
    >
      {loadingMore ? "Loading…" : "Load more threads"}
    </button>
  );
}

function ThreadRows() {
  const { allThreads, nextPage } = useAppContext();

  return (
    <div id="main">
      <div id="threads" hidden={allThreads.length === 0 && nextPage === null}>
        <div className="header">
          <span>Subject</span>
          <span>Date</span>
          <span>#</span>
          <span></span>
        </div>
        <div className="rows">
          {allThreads.map((t) => (
            <Row key={t.id} t={t} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Message({ m }: { m: MailMessage }) {
  const address = m.from.match(/<([^>]+)>/)?.[1] ?? m.from;
  return (
    <div className="messages">
      <div className="message-header">
        <div className="message-header-row">
          {m.fromName ? (
            <span>
              <span className="message-from-name">{m.fromName}</span>
              {" <" + address + ">"}
            </span>
          ) : (
            <span className="message-from-name">{m.from}</span>
          )}
          <span>{new Date(m.date).toLocaleString()}</span>
        </div>
        {m.to ? (
          <div className="message-header-recipients">To: {m.to}</div>
        ) : null}
        {m.cc ? (
          <div className="message-header-recipients">Cc: {m.cc}</div>
        ) : null}
        {m.bcc ? (
          <div className="message-header-recipients">Bcc: {m.bcc}</div>
        ) : null}
      </div>
      <div
        className="message-body"
        dangerouslySetInnerHTML={{ __html: sanitizeHtmlToString(m.body) }}
      />
    </div>
  );
}

function Messages({
  threadId,
  onLoaded,
}: {
  threadId: string;
  onLoaded: () => void;
}) {
  const { fetchThreadMessages } = useAppContext();
  const [messages, setMessages] = useState<MailMessage[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setMessages(null);
    setError("");
    void fetchThreadMessages(threadId).then(
      (result) => {
        if (active) setMessages(result);
      },
      (reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : String(reason));
      },
    );
    return () => {
      active = false;
    };
  }, [threadId, fetchThreadMessages]);

  // Only fires while this component is mounted, i.e. while its thread is
  // still open -- closing the thread before this fires (even if a fetch
  // that was already in flight resolves afterward) means it never does.
  useEffect(() => {
    if (messages !== null) onLoaded();
  }, [messages]);

  if (messages === null) {
    return (
      <div className="row messages-row" data-messages-for={threadId}>
        <div className="cell messages-cell">{error || "Loading..."}</div>
      </div>
    );
  }

  return (
    <div className="row messages-row" data-messages-for={threadId}>
      <div className="cell messages-cell">
        {messages[0]?.userEmail ? (
          <div>
            <a
              className="open-in-gmail"
              href={
                "https://mail.google.com/mail/?authuser=" +
                encodeURIComponent(messages[0].userEmail) +
                "#all/" +
                encodeURIComponent(threadId)
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              Open thread in Gmail
            </a>
          </div>
        ) : null}
        {messages.map((m) => (
          <Message key={m.id} m={m} />
        ))}
      </div>
    </div>
  );
}

export function Inbox({
  mail,
  mailAvailable = true,
  reload,
  senderFooter,
}: InboxProps) {
  return (
    <AppProvider mail={mail} mailAvailable={mailAvailable}>
      <InboxFrame reload={reload} toolbar={<Toolbar />}>
        {senderFooter ? (
          <div className="sender-pane">
            <SenderList />
            <footer className="sender-footer">{senderFooter}</footer>
          </div>
        ) : (
          <SenderList />
        )}
        <ThreadRows />
      </InboxFrame>
    </AppProvider>
  );
}
