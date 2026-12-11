import {
  NOTIFICATION_ACTION_LABELS,
  NOTIFICATION_ACTION_SECTION,
  notificationTime,
  unreadCount,
  type AppNotification,
  type NotificationAction,
} from "@csc-3100-ama/shared";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNotifications } from "../hooks/useNotifications";
import { appColumn, radii, useStyles, useTheme, type Palette } from "../theme";
import type { AppTab, NavigateTo } from "./BottomTabBar";
import { Helper, LinkText } from "./FormFields";
import { Icon } from "./Icon";
import { Text } from "./Text";

const ACTION_TABS: Record<NotificationAction, AppTab> = { budget: "Profile", log_meal: "Explore" };

// Home's bell: the unread count, and a sheet listing the in-app notifications (spending-pace
// warning, meal reminders) with the current spending-pace status (NotificationCenter on the web).
export function NotificationCenter({
  refreshKey,
  onNavigate,
}: {
  refreshKey: unknown;
  onNavigate: NavigateTo;
}) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const { data, loading, error, reload, markRead, dismiss } = useNotifications(refreshKey);
  const [open, setOpen] = useState(false);
  const notifications = data?.notifications ?? [];
  const unread = unreadCount(notifications);
  const close = () => setOpen(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(true);
          void reload();
        }}
        style={styles.bell}>
        <Icon name="bell" color={palette.bellIcon} size={17} />
        {unread > 0 && (
          <View style={styles.badge} importantForAccessibility="no-hide-descendants">
            <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
          </View>
        )}
      </Pressable>

      {open && (
        <Modal transparent animationType="fade" visible onRequestClose={close}>
          <View style={styles.backdrop}>
            <View style={styles.sheet} accessibilityViewIsModal>
              <View style={styles.header}>
                <Text accessibilityRole="header" style={styles.title}>
                  Notifications
                </Text>
                <Action label="Close" onPress={close} />
              </View>
              <ScrollView contentContainerStyle={styles.body}>
                {data && data.budget.kind !== "warning" && (
                  <View style={styles.status}>
                    <Text style={styles.statusTitle}>Spending pace</Text>
                    <Text style={styles.text}>{data.budget.message}</Text>
                  </View>
                )}
                {error ? (
                  <Helper tone="error">
                    {error} <LinkText label="Retry" onPress={() => void reload()} />
                  </Helper>
                ) : null}
                {!data && loading ? (
                  <Text style={styles.muted}>Loading notifications…</Text>
                ) : !data ? null : notifications.length === 0 ? (
                  <Text style={styles.muted}>No notifications right now.</Text>
                ) : (
                  notifications.map((notification) => (
                    <Item
                      key={notification.id}
                      notification={notification}
                      onOpen={(action) => {
                        void markRead(notification.id);
                        close();
                        onNavigate(ACTION_TABS[action], NOTIFICATION_ACTION_SECTION[action]);
                      }}
                      onRead={() => void markRead(notification.id)}
                      onDismiss={() => void dismiss(notification.id)}
                    />
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

function Item({
  notification,
  onOpen,
  onRead,
  onDismiss,
}: {
  notification: AppNotification;
  onOpen: (action: NotificationAction) => void;
  onRead: () => void;
  onDismiss: () => void;
}) {
  const styles = useStyles(makeStyles);
  const action = notification.action;
  const unread = !notification.read_at;
  return (
    <View style={[styles.item, unread && styles.itemUnread]}>
      <View style={styles.itemHead}>
        <Text style={styles.itemTitle}>{notification.title}</Text>
        {unread && (
          <View style={styles.newTag}>
            <Text style={styles.newText}>New</Text>
          </View>
        )}
      </View>
      <Text style={styles.text}>{notification.body}</Text>
      <Text style={styles.time}>{notificationTime(notification.created_at)}</Text>
      <View style={styles.actions}>
        {action && <Action label={NOTIFICATION_ACTION_LABELS[action]} onPress={() => onOpen(action)} />}
        {unread && <Action label="Mark read" onPress={onRead} />}
        <Action label="Dismiss" accessibilityLabel={`Dismiss: ${notification.title}`} onPress={onDismiss} />
      </View>
    </View>
  );
}

function Action({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel?: string; onPress: () => void }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={6}>
      <Text style={styles.action}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    bell: {
      width: 34,
      height: 34,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: p.bellBorder,
      borderRadius: 18,
      backgroundColor: p.bellBg,
    },
    badge: {
      position: "absolute",
      top: -5,
      right: -5,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 5,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 9,
      backgroundColor: p.error,
    },
    badgeText: { fontSize: 10, fontWeight: "800", color: "#ffffff" },
    backdrop: { flex: 1, justifyContent: "flex-end", padding: 16, backgroundColor: "rgba(15, 19, 17, 0.85)" },
    sheet: { ...appColumn, maxHeight: "85%", gap: 12, padding: 20, borderRadius: radii.card, backgroundColor: p.surface },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    title: { fontSize: 17, fontWeight: "800", color: p.mode === "dark" ? p.gold : p.heading },
    body: { gap: 10 },
    status: { gap: 2, padding: 12, borderWidth: 1, borderColor: p.inputBorder, borderRadius: radii.field, backgroundColor: p.pageBg },
    statusTitle: { fontSize: 12, fontWeight: "700", color: p.mode === "dark" ? p.gold : p.heading },
    text: { fontSize: 12, lineHeight: 18, color: p.text },
    muted: { fontSize: 12, color: p.muted },
    item: { gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: p.inputBorder, borderRadius: radii.field, backgroundColor: p.surface },
    itemUnread: { borderColor: p.border, borderLeftWidth: 4, borderLeftColor: p.green },
    itemHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    itemTitle: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: p.mode === "dark" ? p.gold : p.heading },
    newTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: p.green },
    newText: { fontSize: 10, fontWeight: "700", color: p.onGreen },
    time: { fontSize: 11, color: p.muted },
    actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
    action: { fontSize: 12, fontWeight: "700", color: p.link, textDecorationLine: "underline" },
  });
