import { useState, type FormEvent } from "react";
import {
  authErrorMessage,
  isValidEmail,
  normalizeEmail
} from "@csc-3100-ama/shared";
import { BrandHeader } from "../../components/BrandHeader";
import { Field, FormMessage } from "../../components/FormFields";

type EmailConfirmedPageProps = {
  onContinue: () => void;
  // The link was expired, already used or invalid: offer a new confirmation email instead.
  failed?: boolean;
  onResend?: (email: string) => Promise<void>;
};

// Same text whether or not the address has an unconfirmed account, so the page never reveals
// which emails are registered.
export const RESEND_NOTICE =
  "If that email has an account waiting for confirmation, we've sent a new link. Check your inbox.";

function isShownResendError(error: unknown): boolean {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  return (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    status === 429 ||
    error instanceof TypeError
  );
}

export function EmailConfirmedPage({
  onContinue,
  failed = false,
  onResend
}: EmailConfirmedPageProps) {
  if (!failed) {
    return (
      <div className="page-shell">
        <BrandHeader />
        <section className="auth-content">
          <div className="intro-block">
            <h1>Email confirmed</h1>
            <p>Your account is ready. Log in to get started.</p>
          </div>
          <div className="auth-actions">
            <button type="button" className="primary-button" onClick={onContinue}>
              Go to log in
            </button>
          </div>
        </section>
      </div>
    );
  }
  return <ConfirmationLinkFailed onContinue={onContinue} onResend={onResend} />;
}

function ConfirmationLinkFailed({
  onContinue,
  onResend
}: Pick<EmailConfirmedPageProps, "onContinue" | "onResend">) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);

  async function handleResend(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!isValidEmail(normalizeEmail(email))) {
      setError("Enter a valid email address.");
      return;
    }
    if (!onResend) return;
    setSending(true);
    try {
      await onResend(email);
      setNotice(RESEND_NOTICE);
    } catch (err) {
      // Only rate-limit and network problems are shown; any other answer gets the same neutral
      // notice as a success, so the result can't be used to test whether an email is registered.
      if (isShownResendError(err)) setError(authErrorMessage(err));
      else setNotice(RESEND_NOTICE);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="page-shell">
      <BrandHeader />
      <form className="auth-content" onSubmit={handleResend}>
        <div className="intro-block">
          <h1>Confirmation link expired</h1>
          <p>
            This confirmation link is invalid or has expired. Enter your email to get a new one,
            or log in if you already confirmed it.
          </p>
        </div>
        <div className="form-stack">
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            invalid={Boolean(error)}
          />
          <FormMessage error={error} notice={notice} />
        </div>
        <div className="auth-actions">
          <button type="submit" className="primary-button" disabled={sending}>
            {sending ? "Sending…" : "Resend confirmation email"}
          </button>
          <button type="button" className="secondary-button" onClick={onContinue}>
            Go to log in
          </button>
        </div>
      </form>
    </div>
  );
}
