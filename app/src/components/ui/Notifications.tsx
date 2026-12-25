import { type ReactElement, useEffect, useRef, useState } from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import { useNotificationStore, type NotificationItem } from "../../stores/useNotificationStore";

const MAX_VISIBLE = 5;

const STYLES: Record<
  NotificationItem["type"],
  { border: string; icon: ReactElement; iconColor: string }
> = {
  error: {
    border: "border-red-500/20",
    icon: <AlertTriangle size={16} />,
    iconColor: "text-red-400",
  },
  info: {
    border: "border-[#4F8CFF]/40",
    icon: <Info size={16} />,
    iconColor: "text-[#4F8CFF]",
  },
};

const cardClass = (border: string) =>
  `pointer-events-auto relative flex items-start gap-2.5 overflow-hidden rounded-sm border ${border} bg-surface-container-high/95 px-3.5 py-3 shadow-[0_2px_14px_rgba(0,0,0,0.55)] backdrop-blur`;

function NotificationCard({ notification }: { notification: NotificationItem }) {
  const remove = useNotificationStore((s) => s.removeNotification);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const measure = () => setOverflowing(el.scrollHeight - el.clientHeight > 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [notification.message]);

  const style = STYLES[notification.type];
  const canToggle = overflowing || expanded;

  return (
    <div role="alert" className={cardClass(style.border)}>
      <span className={`mt-0.5 shrink-0 ${style.iconColor}`}>{style.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-tight text-on-surface">{notification.title}</p>
        <div className="relative">
          <p
            ref={textRef}
            className={`mt-0.5 whitespace-pre-wrap break-words text-[12px] leading-snug text-on-surface-variant ${
              expanded ? "" : "line-clamp-2"
            } ${!expanded && overflowing ? "pr-16" : ""}`}
          >
            {notification.message}
          </p>
          {canToggle && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="absolute bottom-0 right-0 rounded bg-surface-container-high px-1 text-[11px] font-medium text-[#4F8CFF] hover:underline"
            >
              {expanded ? "show less" : "show more"}
            </button>
          )}
        </div>
      </div>
      <button
        aria-label="Dismiss notification"
        onClick={() => remove(notification.id)}
        className="shrink-0 rounded-md p-0.5 text-on-surface-variant transition-colors hover:bg-white/[0.06] hover:text-on-surface"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function Notifications() {
  const notifications = useNotificationStore((s) => s.notifications);
  // Only the others are limited: the user has to see and close every error.
  const errors = notifications.filter(({ type }) => type === "error");
  const others = notifications.filter(({ type }) => type !== "error");
  const room = Math.max(0, MAX_VISIBLE - errors.length);
  const visible = [...errors, ...(room > 0 ? others.slice(-room) : [])];
  if (visible.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-12 right-4 z-[9999] flex w-[340px] max-w-[calc(100vw-2rem)] flex-col">
      {visible.map((notification, index) => (
        // Each card covers a part of the one below it, like a deck of cards.
        <div key={notification.id} style={{ zIndex: index, marginTop: index === 0 ? 0 : -45 }}>
          <NotificationCard notification={notification} />
        </div>
      ))}
    </div>
  );
}
