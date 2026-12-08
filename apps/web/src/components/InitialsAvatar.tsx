import { initials } from "@csc-3100-ama/shared";

// A circle with the user's initials, in place of a profile photo. The name is always shown next to
// it, so screen readers skip the circle.
export function InitialsAvatar({ name, size = "small" }: { name: string; size?: "small" | "large" }) {
  return (
    <span className={`initials-avatar initials-avatar--${size}`} aria-hidden="true" data-testid="initials-avatar">
      {initials(name)}
    </span>
  );
}
