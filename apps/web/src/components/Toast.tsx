import type { ToastState } from "../hooks/useToast";

// The message bar above the bottom nav, with an optional button (e.g. Undo). Screen readers hear
// "…, Undo available"; while the button has focus, is hovered or pressed, `onHold(true)`.
export function Toast({
  toast,
  onHold,
  onAction,
}: {
  toast: ToastState | null;
  onHold: (held: boolean) => void;
  onAction: () => void;
}) {
  if (!toast) return null;
  const { message, action } = toast;

  return (
    <div className="toast-message" role="status" aria-live="polite">
      <img src="/assets/figma/check-circle.svg" alt="" aria-hidden="true" />
      <span>
        {message}
        {action && <span className="visually-hidden">, {action.label} available</span>}
      </span>
      {action && (
        <button
          type="button"
          className="toast-action"
          onFocus={() => onHold(true)}
          onBlur={() => onHold(false)}
          onPointerEnter={() => onHold(true)}
          onPointerLeave={() => onHold(false)}
          onClick={onAction}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
