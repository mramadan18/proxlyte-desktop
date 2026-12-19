import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="en" className="dark">
      <Head>
        <meta name="color-scheme" content="dark light" />
        <meta
          httpEquiv="Content-Security-Policy"
          content={[
            "default-src 'self'",
            process.env.NODE_ENV === "development"
              ? "script-src 'self' 'unsafe-eval' 'unsafe-inline'"
              : "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self'",
            "img-src 'self' data:",
            process.env.NODE_ENV === "development"
              ? "connect-src 'self' ws://localhost:*"
              : "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'none'",
            "frame-src 'none'",
          ].join("; ")}
        />
        <meta charSet="utf-8" />
      </Head>
      <body className="font-sans antialiased overflow-hidden bg-transparent">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
