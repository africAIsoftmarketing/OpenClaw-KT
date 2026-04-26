import "./globals.css";

export const metadata = {
  title: "OpenClaw Dashboard — KT Edition",
  description: "Trading bot management — Kraken Crypto/USD",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
