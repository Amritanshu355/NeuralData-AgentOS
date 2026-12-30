import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "NeuralData AgentOS 5.0",
  description: "Free cloud and optional on-device models for collaborative AI workflows.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
