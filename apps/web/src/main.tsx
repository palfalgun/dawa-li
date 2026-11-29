import "@fontsource-variable/inter";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "./styles.css";
import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ConfigProvider, LanguageProvider } from "./components/ui";
import { Counter } from "./pages/Counter";
import { Family } from "./pages/Family";
import { Home } from "./pages/Home";
import { Phone } from "./pages/Phone";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Someone who has asked their device for less movement gets fades only, with nothing sliding or growing. */}
    <MotionConfig reducedMotion="user">
      <LanguageProvider>
        <ConfigProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/counter" element={<Counter />} />
              <Route path="/phone/:id" element={<Phone />} />
              <Route path="/family/:id" element={<Family />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ConfigProvider>
      </LanguageProvider>
    </MotionConfig>
  </StrictMode>,
);
