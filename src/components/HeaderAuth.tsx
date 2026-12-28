"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import {
  currentRelativePath,
  googleSignInHref,
  headerDisplayName,
  headerInitial,
  headerShortName,
  notifyAuthChanged,
  parseHeaderUser,
  AUTH_CHANGED_EVENT,
  type HeaderUser,
} from "@/lib/auth/header";

export function HeaderAuth() {
  const router = useRouter();
  const pathname = usePathname();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [user, setUser] = useState<HeaderUser | null | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  function startGoogleSignIn(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    const search = window.location.search;
    window.location.assign(
      googleSignInHref(currentRelativePath(pathname || "/", search)),
    );
  }

  useEffect(() => {
    let cancelled = false;

    async function loadMe() {
      try {
        const response = await fetch("/api/me", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (cancelled) return;
        if (response.status === 401 || !response.ok) {
          setUser(null);
          setMenuOpen(false);
          return;
        }
        const payload: unknown = await response.json();
        if (cancelled) return;
        setUser(parseHeaderUser(payload));
      } catch {
        if (!cancelled) {
          setUser(null);
          setMenuOpen(false);
        }
      }
    }

    void loadMe();

    function onAuthChanged() {
      void loadMe();
    }

    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      setUser(null);
      setMenuOpen(false);
      notifyAuthChanged();
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  if (user === undefined) {
    return (
      <div className="cm-header-auth" aria-hidden="true">
        <span className="cm-header-auth__skeleton" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="cm-header-auth">
        <a
          href="/api/auth/google"
          className="cm-btn cm-btn--secondary cm-header-auth__signin"
          onClick={startGoogleSignIn}
        >
          Sign in
        </a>
      </div>
    );
  }

  const displayName = headerDisplayName(user);
  const shortName = headerShortName(user);

  return (
    <div className="cm-header-auth" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="cm-header-auth__chip"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-label={`Account menu for ${displayName}`}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {user.avatarUrl ? (
          // Google profile photos are remote and not in next/image config.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatarUrl}
            alt=""
            width={24}
            height={24}
            className="cm-header-auth__avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="cm-header-auth__initial" aria-hidden="true">
            {headerInitial(user)}
          </span>
        )}
        <span className="cm-header-auth__name">{shortName}</span>
      </button>

      {menuOpen ? (
        <div className="cm-header-auth__menu" id={menuId} role="menu">
          <div className="cm-header-auth__identity">
            <div className="cm-header-auth__identity-name">{displayName}</div>
            <div className="cm-header-auth__identity-email">{user.email}</div>
          </div>
          <Link
            href="/mock-trading"
            className="cm-header-auth__item"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
          >
            Mock trading
          </Link>
          <button
            type="button"
            className="cm-header-auth__item cm-header-auth__item--button"
            role="menuitem"
            onClick={() => void signOut()}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
