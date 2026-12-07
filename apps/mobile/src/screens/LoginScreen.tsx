import { authErrorMessage, isInvalidCredentials, isValidEmail, normalizeEmail } from "@csc-3100-ama/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { AuthPage, IntroBlock } from "../components/AuthLayout";
import { Field, FormMessage, LinkButton, LinkText, PrimaryButton } from "../components/FormFields";
import { GoogleSignIn } from "../components/GoogleSignIn";
import { Text } from "../components/Text";
import { useGoogleSignIn } from "../hooks/useGoogleSignIn";
import { validateLogin, type LoginField } from "../lib/loginValidation";
import { useStyles } from "../theme";

// LoginPage on the web. "Forgot password?" sends the same reset email as the web; its link opens
// the web reset page in the browser.
export function LoginScreen({ onCreateAccount }: { onCreateAccount: () => void }) {
  const styles = useStyles(makeStyles);
  const { signIn, resetPassword } = useAuth();
  const google = useGoogleSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [invalidField, setInvalidField] = useState<LoginField | "both" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setError("");
    setNotice("");
    setInvalidField(null);
    const issue = validateLogin(email, password);
    if (issue) {
      setInvalidField(issue.field);
      setError(issue.message);
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      if (isInvalidCredentials(err)) setInvalidField("both");
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPassword() {
    setError("");
    setInvalidField(null);
    setNotice("");
    if (!isValidEmail(normalizeEmail(email))) {
      setError("Enter your email above, then choose Forgot password.");
      return;
    }
    try {
      await resetPassword(email);
      setNotice("Check your email to reset your password, then log in here.");
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  const flagged = (field: LoginField) => invalidField === field || invalidField === "both";

  return (
    <AuthPage>
      <IntroBlock title="Welcome back">Log in to continue planning meals that fit your goals.</IntroBlock>

      <View style={styles.stack}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          invalid={flagged("email")}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          password
          autoComplete="current-password"
          textContentType="password"
          invalid={flagged("password")}
        />
        <FormMessage error={error || google.error} notice={notice} />
        <LinkButton label="Forgot password?" align="right" onPress={() => void handleForgotPassword()} />
      </View>

      <View style={styles.actions}>
        <PrimaryButton
          label={submitting ? "Logging in…" : "Log in"}
          onPress={() => void handleSubmit()}
          disabled={submitting || google.loading}
        />
        <GoogleSignIn onPress={() => void google.start()} loading={google.loading} />
      </View>

      <Text style={styles.switchCopy}>
        New to PolyProvision? <LinkText label="Create an account" onPress={onCreateAccount} />
      </Text>
    </AuthPage>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    stack: { gap: 18 },
    actions: { gap: 18 },
    switchCopy: { fontSize: 13, lineHeight: 18, textAlign: "center", color: "#5d6865" },
  });
