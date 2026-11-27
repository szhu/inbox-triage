import { PUBLIC_EMAIL_PROVIDERS } from "./public-email-providers";
import { PUBLIC_SUFFIXES } from "./public-suffixes";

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

// Groups a sender by organization: a public email address (gmail.com, etc.)
// groups by its full address; anything else groups by "suffix + one label",
// e.g. hello@x.y.example.com -> example.com, hello@x.y.example.co.uk -> example.co.uk.
export function groupForSender(sender: string): string {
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
