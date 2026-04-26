import "./globals.css";

export const metadata = {
  title: "OpenClaw Dashboard — QT Edition",
  description: "Trading bot management — Questrade TSX/CAD",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
