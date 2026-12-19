import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <meta httpEquiv="Content-Security-Policy" content={[
          "default-src 'self'",
          process.env.NODE_ENV === "development"
            ? "script-src 'self' 'unsafe-eval' 'unsafe-inline'"
            : "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data:",
          process.env.NODE_ENV === "development" ? "connect-src 'self' ws://localhost:*" : "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "frame-src 'none'",
        ].join("; ")} />
        <meta charSet="utf-8" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@200;300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
      </Head>
      <body className="min-h-screen font-sans antialiased bg-[#0a0a0c] text-[#141414] dark:text-white overflow-hidden selection:bg-[#1856FF]/30">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
