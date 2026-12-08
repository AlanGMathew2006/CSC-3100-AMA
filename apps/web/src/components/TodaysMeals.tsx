import {
  loggedTotal,
  logTime,
  money,
  removeLogPrompt,
  TODAYS_MEALS_SHOWN,
  type MealLog,
  type RemoveLogResult,
} from "@csc-3100-ama/shared";
import { useEffect, useRef, useState } from "react";

// Today's logged meals on Home (newest first), with the count and total in the header, the newest
// few until "Show all", and Remove for a meal added by mistake. Remove asks first; while the
// request is out the dialog's buttons are disabled and a second click is ignored. On success the
// dialog closes and `onRemoved` gets the message (the page reloads its data).
export function TodaysMeals({
  logs,
  onRemove,
  onRemoved,
}: {
  logs: MealLog[];
  onRemove: (log: MealLog) => Promise<RemoveLogResult>;
  onRemoved: (message: string) => void;
}) {
  const [pending, setPending] = useState<MealLog | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  const close = () => {
    if (inFlight.current) return;
    setPending(null);
    setError("");
  };

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  async function confirm() {
    if (!pending || inFlight.current) return;
    inFlight.current = true;
    setRemoving(true);
    setError("");
    const result = await onRemove(pending);
    inFlight.current = false;
    setRemoving(false);
    if (result.ok) {
      setPending(null);
      onRemoved(result.message);
    } else {
      setError(result.error);
    }
  }

  const prompt = pending ? removeLogPrompt(pending) : null;
  const shown = showAll ? logs : logs.slice(0, TODAYS_MEALS_SHOWN);

  return (
    <section className="todays-meals" aria-labelledby="todays-meals-title">
      <div className="todays-meals-header">
        <h2 id="todays-meals-title">
          {"Today's meals"}
          {logs.length > 0 && ` (${logs.length})`}
        </h2>
        {logs.length > 0 && <span className="todays-meals-total">{money(loggedTotal(logs))}</span>}
      </div>
      {logs.length === 0 ? (
        <p className="todays-meals-empty">Nothing logged today yet.</p>
      ) : (
        <ul className="todays-meals-list">
          {shown.map((log) => (
            <li key={log.id}>
              <strong>{log.name}</strong>
              {logTime(log) && <small>{logTime(log)}</small>}
              {log.price ? <small>{money(Number(log.price))}</small> : null}
              <button
                type="button"
                className="text-link"
                aria-label={`Remove ${log.name}`}
                onClick={() => setPending(log)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {logs.length > TODAYS_MEALS_SHOWN && (
        <button type="button" className="link-button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all (${logs.length})`}
        </button>
      )}
      {pending && prompt && (
        <div className="sheet-backdrop" role="presentation" onMouseDown={close}>
          <section
            className="nutrition-sheet remove-log-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-log-title"
            aria-describedby="remove-log-detail"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="remove-log-title">{prompt.title}</h2>
            <p id="remove-log-detail">{prompt.detail}</p>
            {error && (
              <p className="field-helper error" role="alert">
                {error}
              </p>
            )}
            <div className="remove-log-actions">
              <button type="button" className="secondary-button" disabled={removing} onClick={close} autoFocus>
                Cancel
              </button>
              <button type="button" className="primary-button" disabled={removing} onClick={() => void confirm()}>
                {removing ? "Removing…" : "Remove"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
