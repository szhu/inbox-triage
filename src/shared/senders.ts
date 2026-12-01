import type { MailThread } from "./mail";
import { PUBLIC_EMAIL_PROVIDERS } from "./public-email-providers";
import { PUBLIC_SUFFIXES } from "./public-suffixes";

export type SenderGroupCriterion =
  | { by: "domain"; domain: string }
  | { by: "address"; address: string }
  | { by: "mailingList"; mailingList: string };

export interface SenderGroup {
  id: string;
  criterion: SenderGroupCriterion | null;
  threads: MailThread[];
}

export function senderGroupValue(criterion: SenderGroupCriterion) {
  switch (criterion.by) {
    case "domain":
      return criterion.domain;
    case "address":
      return criterion.address;
    case "mailingList":
      return criterion.mailingList;
  }
}

export function matchesSenderGroup(
  thread: MailThread,
  criterion: SenderGroupCriterion,
) {
  return (
    thread.senderGroup === senderGroupValue(criterion) &&
    thread.isMailingList === (criterion.by === "mailingList")
  );
}

// Use the List-Post mailto address when Precedence is list. The address
// groups messages from different posters on the same mailing list.
export function getMailingListInfo(listPost: string, precedence: string) {
  if (!listPost || precedence.toLowerCase() !== "list") return null;
  const match = listPost.match(/<mailto:([^>]+)>/i);
  return match ? { id: match[1].toLowerCase() } : null;
}

// The display name portion of a "Name <addr>" sender, or "" if there is none
// (including when the "name" is just the address again, e.g. "a@b.com <a@b.com>").
export function senderDisplayName(sender: string): string {
  const match = sender.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
  if (!match) return "";
  const [, name, address] = match;
  return name.trim().toLowerCase() === address.trim().toLowerCase()
    ? ""
    : name.trim();
}

// Trim a leading "Team" or trailing "Notification", "Notifications", or
// "Receipts" unless that word also appears in the sender group.
export function trimSenderDisplayName(
  name: string,
  senderGroup: string,
): string {
  const match = name.match(/^(team)\s+|\s+(notifications?|receipts)$/i);
  if (!match) return name;
  const word = (match[1] ?? match[2]).toLowerCase();
  if (senderGroup.toLowerCase().includes(word)) return name;
  return (
    name.slice(0, match.index) + name.slice(match.index! + match[0].length)
  );
}

function senderAddress(sender: string): string {
  const bracketed = sender.match(/<([^>]+)>/);
  return (bracketed ? bracketed[1] : sender).trim().toLowerCase();
}

// Groups a sender by organization: a public email address (gmail.com, etc.)
// groups by its full address; anything else groups by "suffix + one label",
// e.g. hello@x.y.example.com -> example.com, hello@x.y.example.co.uk -> example.co.uk.
export function groupForSender(sender: string): string {
  const address = senderAddress(sender);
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

export function groupThreads(threads: MailThread[]): SenderGroup[] {
  const groups = new Map<string, [MailThread, ...MailThread[]]>();
  for (const thread of threads) {
    const group = groups.get(thread.senderGroup);
    if (group) group.push(thread);
    else groups.set(thread.senderGroup, [thread]);
  }

  return Array.from(groups, ([id, threads]) => {
    const first = threads[0];
    let criterion: SenderGroupCriterion | null;
    // A list and a sender can share a posting address but require different searches.
    if (
      !id ||
      threads.some((thread) => thread.isMailingList !== first.isMailingList)
    ) {
      criterion = null;
    } else if (first.isMailingList) {
      criterion = { by: "mailingList", mailingList: first.listId };
    } else if (id === senderAddress(first.sender)) {
      criterion = { by: "address", address: id };
    } else {
      criterion = { by: "domain", domain: id };
    }
    return { id, criterion, threads };
  });
}
