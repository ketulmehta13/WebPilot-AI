"use client";

/** Replaces the whole document when the root layout fails, so it cannot use the app's styles or components. */
export default function GlobalError({ retry }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center", fontFamily: "system-ui, sans-serif", colorScheme: "light dark" }}>
        <title>WebPilot AI</title>
        <main role="alert">
          <h1 style={{ fontSize: 24 }}>WebPilot could not be loaded</h1>
          <p>The problem is on our side. Your tasks are not affected.</p>
          <button type="button" onClick={() => retry()} style={{ marginTop: 16, padding: "10px 18px", font: "inherit" }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
