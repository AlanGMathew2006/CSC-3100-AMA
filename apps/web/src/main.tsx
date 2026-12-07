import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { PasswordRecoveryProvider } from "./auth/passwordRecovery";
import "./App.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PasswordRecoveryProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </PasswordRecoveryProvider>
  </React.StrictMode>,
);
