import {
  NOTIFICATION_ACTION_LABELS,
  NOTIFICATION_ACTION_SECTION,
  notificationTime,
  unreadCount,
  type NotificationAction,
} from "@csc-3100-ama/shared";
import { useState } from "react";
import { useNotifications } from "../hooks/useNotifications";
import type { AppTab, NavigateTo } from "./BottomNav";

const ACTION_TABS: Record<NotificationAction, AppTab> = { budget: "profile", log_meal: "explore" };

// Home's bell: the unread count, and a sheet listing the in-app notifications (spending-pace
// warning, meal reminders) with the current spending-pace status above them.
export function NotificationCenter({
  refreshKey,
  onNavigate,
}: {
  refreshKey: unknown;
  onNavigate: NavigateTo;
}) {
  const { data, loading, error, reload, markRead, dismiss } = useNotifications(refreshKey);
  const [open, setOpen] = useState(false);
  const notifications = data?.notifications ?? [];
  const unread = unreadCount(notifications);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        className="alert-button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          void reload();
        }}
      >
        <img src="/assets/figma/bell-dot.svg" alt="" aria-hidden="true" />
        {unread > 0 && (
          <span className="alert-badge" aria-hidden="true">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="sheet-backdrop" role="presentation" onMouseDown={close}>
          <section
            className="nutrition-sheet notification-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notifications-title"
            onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") close();
            }}
          >
            <div className="notification-sheet-header">
              <h2 id="notifications-title">Notifications</h2>
              <button type="button" className="link-button" onClick={close} autoFocus>
                Close
              </button>
            </div>

            {data && data.budget.kind !== "warning" && (
              <p className="notification-status">
                <strong>Spending pace</strong> {data.budget.message}
              </p>
            )}

            {error && (
              <p className="field-helper error" role="alert">
                {error}{" "}
                <button type="button" className="link-button" onClick={() => void reload()}>
                  Retry
                </button>
              </p>
            )}
            {!data && loading ? (
              <p className="notification-empty" role="status">Loading notifications…</p>
            ) : !data ? null : notifications.length === 0 ? (
              <p className="notification-empty">No notifications right now.</p>
            ) : (
              <ul className="notification-list">
                {notifications.map((notification) => {
                  const action = notification.action;
                  return (
                    <li
                      key={notification.id}
                      className={`notification-item${notification.read_at ? "" : " notification-item--unread"}`}
                    >
                      <div className="notification-item-head">
                        <strong>{notification.title}</strong>
                        {!notification.read_at && <span className="notification-new">New</span>}
                      </div>
                      <p>{notification.body}</p>
                      <time dateTime={notification.created_at}>{notificationTime(notification.created_at)}</time>
                      <div className="notification-actions">
                        {action && (
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => {
                              void markRead(notification.id);
                              close();
                              onNavigate(ACTION_TABS[action], NOTIFICATION_ACTION_SECTION[action]);
                            }}
                          >
                            {NOTIFICATION_ACTION_LABELS[action]}
                          </button>
                        )}
                        {!notification.read_at && (
                          <button type="button" className="link-button" onClick={() => void markRead(notification.id)}>
                            Mark read
                          </button>
                        )}
                        <button
                          type="button"
                          className="link-button"
                          aria-label={`Dismiss: ${notification.title}`}
                          onClick={() => void dismiss(notification.id)}
                        >
                          Dismiss
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
