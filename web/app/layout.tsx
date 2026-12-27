import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Lost in Saigon: a speaking game for the whole class",
  description: "One phone, one projector, 45 students, and everybody has to speak. Guide Ben, a very lost backpacker, across Saigon in English.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F6EFDD" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
