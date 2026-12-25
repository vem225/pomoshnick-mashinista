import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { applyAppearance, loadAppearance } from "./lib/settings";
import "@fontsource-variable/geist";
import "./styles.css";

// Применяем сохранённое оформление до первой отрисовки, чтобы не было вспышки темы.
applyAppearance(loadAppearance());

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
