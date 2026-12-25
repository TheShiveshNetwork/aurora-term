import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { RootLayout } from "./components/layout/RootLayout";
import { trackPageView } from "./lib/analytics";
import { readSignInError } from "./lib/aurora";
import LandingPage from "./pages/Landing/LandingPage";
import SignInPage from "./pages/SignIn/SignInPage";
import AuthCallbackPage from "./pages/AuthCallback/AuthCallbackPage";
import DownloadPage from "./pages/Download/DownloadPage";
import PrivacyPage from "./pages/Privacy/PrivacyPage";
import "./styles/globals.css";

function SignInErrorPage({ error }: { error: string }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="max-w-sm text-center">
        <img src="/aurora-icon.png" alt="Aurora" className="mx-auto mb-5 h-10 w-10 rounded-lg object-contain" />
        <p className="text-[14px] text-on-surface-variant">Sign-in failed.</p>
        <p className="mt-2 text-[12px] text-on-surface-variant/70">{error}</p>
        <a
          href="/signin"
          className="mt-5 inline-block rounded-full border border-outline bg-surface px-5 py-2.5 text-[13px] font-medium transition-colors hover:border-primary/50"
        >
          Back to sign in
        </a>
      </div>
    </div>
  );
}

// Intercept same-origin internal link clicks so navigation happens client-side
// (pushState) instead of a full reload. External links, new-tab targets, and
// in-page hash anchors fall through to the browser's default behavior.
function useClientRouter() {
  // `visit` changes with every navigation, also with one to the same page.
  const [page, setPage] = useState({ pathname: location.pathname, visit: 0 });

  useEffect(() => {
    const showLocation = () => setPage(({ visit }) => ({ pathname: location.pathname, visit: visit + 1 }));

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      const href = anchor?.getAttribute("href");
      if (!anchor || !href || anchor.target || href.startsWith("#") || anchor.origin !== location.origin) return;
      event.preventDefault();
      if (anchor.href !== location.href) history.pushState({}, "", href);
      showLocation();
    };

    window.addEventListener("popstate", showLocation);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("popstate", showLocation);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return page;
}

function Page({ pathname }: { pathname: string }) {
  const error = readSignInError();
  if (error) return <SignInErrorPage error={error} />;
  if (pathname.startsWith("/signin")) return <SignInPage />;
  if (pathname.startsWith("/auth/callback")) return <AuthCallbackPage />;
  if (pathname.startsWith("/download")) return <DownloadPage />;
  if (pathname.startsWith("/privacy")) return <PrivacyPage />;
  return <LandingPage />;
}

function App() {
  const { pathname, visit } = useClientRouter();
  useEffect(() => trackPageView(pathname), [pathname]);

  return (
    <RootLayout visit={visit}>
      <Page pathname={pathname} />
    </RootLayout>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
