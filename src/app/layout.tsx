import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";
import { AppProviders } from "@/components/providers/app-providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  axes: ["opsz"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-source",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Asset Management",
    template: "%s | Asset Management",
  },
  description:
    "Enterprise Digital Asset Management platform for secure document governance, version control, and role-based collaboration.",
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var root = document.documentElement;
    var pref = localStorage.getItem('asset-dam:theme-preference');
    var legacy = localStorage.getItem('boardui:theme');
    var resolved = 'light';
    if (pref === 'dark') resolved = 'dark';
    else if (pref === 'light') resolved = 'light';
    else if (!pref && (legacy === 'dark' || legacy === 'light')) resolved = legacy;
    else resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.classList.toggle('dark', resolved === 'dark');
    localStorage.setItem('boardui:theme', resolved);

    var accentRaw = localStorage.getItem('boardui:accent');
    if (accentRaw) {
      var parsed = JSON.parse(accentRaw);
      if (parsed && parsed.ramp) {
        var stops = [50,100,200,300,400,500,600,700,800,900,950];
        for (var i = 0; i < stops.length; i++) {
          var s = stops[i];
          if (parsed.ramp[s]) root.style.setProperty('--color-accent-' + s, parsed.ramp[s]);
        }
        var label = parsed.selection && parsed.selection.kind === 'preset' ? parsed.selection.hue : (parsed.selection && parsed.selection.hex) || 'custom';
        root.setAttribute('data-accent', label);
      }
    }

    if (localStorage.getItem('asset-dam:reduced-motion') === 'true') {
      root.setAttribute('data-reduced-motion', 'true');
    }
    if (localStorage.getItem('asset-dam:density') === 'compact') {
      root.setAttribute('data-density', 'compact');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-background-full font-sans text-text-primary flex flex-col">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
