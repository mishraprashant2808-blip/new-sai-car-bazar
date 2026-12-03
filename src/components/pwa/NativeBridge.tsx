"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { Network } from "@capacitor/network";
import { RefreshCw, WifiOff } from "lucide-react";

export default function NativeBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const pathnameRef = useRef(pathname);
  const lastBackPressRef = useRef(0);

  const [exitToast, setExitToast] = useState(false);
  const [nativeOffline, setNativeOffline] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isNative = Capacitor.isNativePlatform();

    if (isNative) {
      // 1. Configure Status Bar (dark theme, zero white flash)
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: "#070B14" }).catch(() => {});
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});

      // 2. Hide native splash screen cleanly once app renders
      SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});

      // 3. Hardware Back Button Navigation
      let backListenerHandle: { remove: () => Promise<void> } | null = null;
      CapApp.addListener("backButton", ({ canGoBack }) => {
        if (pathnameRef.current !== "/" && (canGoBack || window.history.length > 1)) {
          window.history.back();
          return;
        }

        const now = Date.now();
        if (now - lastBackPressRef.current < 2000) {
          CapApp.exitApp();
        } else {
          lastBackPressRef.current = now;
          setExitToast(true);
          setTimeout(() => setExitToast(false), 2000);
        }
      })
        .then((handle) => {
          backListenerHandle = handle;
        })
        .catch(() => {});

      // 4. Native Network Listener
      let networkHandle: { remove: () => Promise<void> } | null = null;
      Network.getStatus()
        .then((status) => {
          setNativeOffline(!status.connected);
        })
        .catch(() => {});

      Network.addListener("networkStatusChange", (status) => {
        setNativeOffline(!status.connected);
      })
        .then((handle) => {
          networkHandle = handle;
        })
        .catch(() => {});

      return () => {
        backListenerHandle?.remove().catch(() => {});
        networkHandle?.remove().catch(() => {});
      };
    }
  }, []);

  // 5. Smooth Pull-to-Refresh for mobile / APK view
  useEffect(() => {
    if (typeof window === "undefined") return;

    let startY = 0;
    let pulling = false;

    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY <= 0 && e.touches.length === 1) {
        const target = e.target as HTMLElement | null;
        if (target && target.closest("input, textarea, select, [role='dialog']")) {
          return;
        }
        startY = e.touches[0].clientY;
        pulling = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pulling || isRefreshing) return;
      const currentY = e.touches[0].clientY;
      const diff = currentY - startY;
      if (diff > 15 && window.scrollY <= 0) {
        setPullDistance(Math.min(diff * 0.45, 90));
      } else if (diff < 0) {
        pulling = false;
        setPullDistance(0);
      }
    };

    const onTouchEnd = () => {
      if (!pulling) return;
      pulling = false;
      setPullDistance((prev) => {
        if (prev >= 68) {
          setIsRefreshing(true);
          router.refresh();
          window.dispatchEvent(new Event("nscb-pull-refresh"));
          setTimeout(() => {
            setIsRefreshing(false);
            setPullDistance(0);
          }, 700);
          return 52;
        }
        return 0;
      });
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [isRefreshing, router]);

  return (
    <>
      {/* Pull-to-Refresh Indicator */}
      {(pullDistance > 10 || isRefreshing) && (
        <div
          style={{ transform: `translate(-50%, ${Math.max(pullDistance - 40, 8)}px)` }}
          className="fixed top-2 left-1/2 z-[60] bg-[#0F1827] border border-[#273549] text-white p-2.5 rounded-full shadow-2xl flex items-center justify-center transition-transform duration-150 pointer-events-none"
        >
          <RefreshCw
            className={`w-5 h-5 text-[#ED0000] ${isRefreshing ? "animate-spin" : ""}`}
          />
        </div>
      )}

      {/* Native Offline Banner */}
      {nativeOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-amber-500 text-slate-950 font-bold text-xs px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 border border-amber-300"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline — Cached Catalog Ready</span>
        </div>
      )}

      {/* Android Back-to-Exit Toast */}
      {exitToast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] bg-slate-900/95 text-white text-xs font-semibold px-4 py-2.5 rounded-full border border-slate-700 shadow-2xl"
        >
          Press back again to exit Sai Car Bazar
        </div>
      )}
    </>
  );
}
