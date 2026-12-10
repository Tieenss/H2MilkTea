import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { AppearanceProvider } from "@/components/AppearanceProvider";
import { getThemeBootstrapScript } from "@/lib/themes/registry";
import { Analytics } from "@vercel/analytics/next";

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
    <html lang="vi" suppressHydrationWarning>
      <head>
        {/* Bootstrap đồng bộ Theme & Dark Mode trước khi vẽ để chống FOUC */}
        <script dangerouslySetInnerHTML={{ __html: getThemeBootstrapScript() }} />
        {/* Google Fonts cho tùy chọn cài đặt font hệ thống */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&family=Inter:wght@300;400;500;600;700&family=Lexend:wght@300;400;500;600;700&family=Roboto:wght@300;400;500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased min-h-screen text-gray-900 bg-gray-50 dark:bg-gray-950 dark:text-gray-100" suppressHydrationWarning>
        <AppearanceProvider />
        {children}
        <ToastProvider />
        {process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === 'true' && <Analytics />}
      </body>
    </html>
  );
}
