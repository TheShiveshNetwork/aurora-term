interface DataLayerEvent {
  event: string;
  page_location: string;
  page_path: string;
  page_title: string;
}

declare global {
  interface Window {
    dataLayer?: DataLayerEvent[];
  }
}

/** Without the query, as that of the sign-in is nobody else's business. */
export function trackPageView(pathname: string): void {
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push({
    event: "page_view",
    page_location: `${window.location.origin}${pathname}`,
    page_path: pathname,
    page_title: document.title,
  });
}
