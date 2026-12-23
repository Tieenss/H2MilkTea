import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Be_Vietnam_Pro, Inter, Lexend, Roboto } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { AppearanceProvider } from "@/components/providers/AppearanceProvider";
import { RouteProgress } from "@/components/ui/route-progress";
import { getThemeBootstrapScript } from "@/lib/themes/registry";
import { Analytics } from "@vercel/analytics/next";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  variable: "--font-inter",
});

const lexend = Lexend({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  variable: "--font-lexend",
});

const roboto = Roboto({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "700"],
  display: "swap",
  variable: "--font-roboto",
});

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export async function generateMetadata(): Promise<Metadata> {
  let isDoAnHost = process.env.NEXT_PUBLIC_IS_DOAN === "true";
  try {
    const hdrs = await headers();
    const host = (hdrs.get("x-forwarded-host") || hdrs.get("host") || "").toLowerCase();
    if (host.includes("doan")) {
      isDoAnHost = true;
    }
  } catch {
    // Fallback during static generation if headers() is not available
  }

  if (isDoAnHost) {
    return {
      title: "H2 MilkTea (Đồ Án)",
      description: "Hệ thống quản lý thông minh - Bản Đồ Án",
      manifest: "/manifest-doan.json",
      icons: {
        icon: [
          { url: "/favicon-doan.ico?v=doan" },
          { url: "/icon-doan.png?v=doan", type: "image/png" },
          { url: "/icon-doan-192.png?v=doan", sizes: "192x192", type: "image/png" },
          { url: "/icon-doan-512.png?v=doan", sizes: "512x512", type: "image/png" },
        ],
        shortcut: "/favicon-doan.ico?v=doan",
        apple: [
          { url: "/apple-touch-icon-doan.png?v=doan", sizes: "180x180", type: "image/png" },
        ],
      },
      appleWebApp: {
        capable: true,
        statusBarStyle: "default",
        title: "H2 MilkTea ĐA",
      },
      other: {
        "apple-mobile-web-app-capable": "yes",
        "mobile-web-app-capable": "yes",
      },
    };
  }

  return {
    title: "H2 MilkTea",
    description: "Hệ thống quản lý thông minh",
    manifest: "/manifest.json",
    icons: {
      icon: [
        { url: "/favicon.ico" },
        { url: "/icon.png", type: "image/png" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      shortcut: "/favicon.ico",
      apple: [
        { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "H2 MilkTea",
    },
    other: {
      "apple-mobile-web-app-capable": "yes",
      "mobile-web-app-capable": "yes",
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${inter.variable} ${lexend.variable} ${roboto.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Bootstrap đồng bộ Theme & Dark Mode trước khi vẽ để chống FOUC */}
        <script dangerouslySetInnerHTML={{ __html: getThemeBootstrapScript() }} />
      </head>
      <body className="antialiased min-h-screen text-gray-900 bg-gray-50 dark:bg-gray-950 dark:text-gray-100" suppressHydrationWarning>
        <AppearanceProvider />
        <RouteProgress />
        {children}
        <ToastProvider />
        {process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === 'true' && <Analytics />}
      </body>
    </html>
  );
}
