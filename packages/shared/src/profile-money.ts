import type { Profile } from "./index.js";

// The Profile page's two money fields, as typed text.
export interface MoneyFields {
  balance: string;
  target: string;
}

export const moneyFields = (
  profile: Pick<Profile, "dining_dollars_balance" | "daily_spending_target">,
): MoneyFields => ({
  balance: String(profile.dining_dollars_balance),
  target: String(profile.daily_spending_target ?? ""),
});

// Only the money fields the student edited. Logging a meal changes the balance on the server, so
// sending back an untouched (and possibly old) value would undo that spending.
export function changedMoney(loaded: MoneyFields, edited: MoneyFields) {
  return {
    ...(edited.balance === loaded.balance ? {} : { dining_dollars_balance: Number(edited.balance) }),
    ...(edited.target === loaded.target ? {} : { daily_spending_target: Number(edited.target) }),
  };
}
