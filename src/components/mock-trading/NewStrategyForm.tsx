"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CoinLogo } from "@/components/CoinLogo";
import { MAX_STRATEGY_COINS, MAX_STRATEGY_NAME } from "@/lib/trading/validate";
import { MethodIcon } from "./MethodIcon";

type FormCoin = {
  slug: string;
  symbol: string;
  name: string | null;
  ticker: string | null;
};

type FormMethod = {
  id: string;
  name: string;
  coins: FormCoin[];
};

function coinLabel(coin: FormCoin): string {
  return coin.name ?? coin.ticker ?? coin.slug;
}

function coinTicker(coin: FormCoin): string | null {
  const ticker = coin.ticker?.trim();
  return ticker ? ticker : null;
}

export function NewStrategyForm({
  methods,
  methodId,
  onCancel,
  onCreated,
}: {
  methods: FormMethod[];
  methodId: string;
  onCancel: () => void;
  onCreated: () => Promise<void>;
}) {
  const method = useMemo(
    () => methods.find((item) => item.id === methodId) ?? methods[0],
    [methods, methodId],
  );
  const defaultName = method?.name ? `${method.name} strategy` : "";
  const [name, setName] = useState(defaultName);
  const [draftName, setDraftName] = useState(defaultName);
  const [renaming, setRenaming] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const renameInput = useRef<HTMLInputElement>(null);

  const coins = method?.coins ?? [];
  const selectedCoins = selected
    .map((slug) => coins.find((coin) => coin.slug === slug))
    .filter((coin): coin is FormCoin => Boolean(coin));
  const needle = query.trim().toLowerCase();
  const visibleCoins = needle
    ? coins.filter((coin) => {
        const haystack = [coin.name, coin.ticker, coin.symbol, coin.slug]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      })
    : coins;

  useEffect(() => {
    if (!renaming) return;
    renameInput.current?.focus();
    renameInput.current?.select();
  }, [renaming]);

  function toggle(slug: string) {
    setSelected((current) => {
      if (current.includes(slug)) return current.filter((item) => item !== slug);
      if (current.length >= MAX_STRATEGY_COINS) return current;
      return [...current, slug];
    });
  }

  function startRename() {
    setDraftName(name);
    setRenaming(true);
  }

  function saveRename() {
    const next = draftName.trim();
    if (next) setName(next);
    setRenaming(false);
  }

  function cancelRename() {
    setDraftName(name);
    setRenaming(false);
  }

  async function submit() {
    setSaving(true);
    setError(null);
    const response = await fetch("/api/strategies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ methodId: method?.id, name, coins: selected }),
    });
    const json = (await response.json()) as { error?: string };
    setSaving(false);
    if (!response.ok) {
      setError(json.error ?? "Could not start strategy");
      return;
    }
    await onCreated();
  }

  return (
    <section className="mmt-panel mmt-panel--create" id="new-strategy-form" aria-labelledby="new-strategy-name" tabIndex={-1}>
      <header className="mmt-head">
        <span className="mmt-head__tile">
          <MethodIcon methodId={method?.id ?? methodId} size={26} />
        </span>
        <div className="mmt-head__text">
          <div className="mmt-eyebrow mmt-eyebrow--indigo">
            New strategy · {method?.name ?? "Selected"} method
          </div>
          {renaming ? (
            <div className="mmt-rename">
              <input
                ref={renameInput}
                id="new-strategy-name"
                className="mmt-rename__input"
                type="text"
                aria-label="Strategy name"
                maxLength={MAX_STRATEGY_NAME}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    saveRename();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancelRename();
                  }
                }}
              />
              <button className="mmt-btn mmt-btn--primary mmt-btn--sm" type="button" onClick={saveRename}>
                <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                Save
              </button>
              <button className="mmt-btn mmt-btn--sm" type="button" onClick={cancelRename}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="mmt-name">
              <h2 className="mmt-name__text" id="new-strategy-name">
                {name}
              </h2>
              <button className="mmt-btn mmt-btn--chip" type="button" onClick={startRename}>
                <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5z" />
                  <path d="M14.5 6l3.5 3.5" />
                </svg>
                Rename
              </button>
            </div>
          )}
        </div>
        <button className="mmt-iconbtn" type="button" aria-label="Close" onClick={onCancel}>
          <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      <div className="mmt-body">
        <div className="mmt-coinbar">
          <span className="mmt-eyebrow" id="new-strategy-coins-label">
            Coins
          </span>
          <span className="mmt-count">
            {selected.length} of {MAX_STRATEGY_COINS} selected
          </span>
          <span className="mmt-coinbar__spacer" />
          <label className="mmt-search">
            <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              placeholder={`Search ${coins.length} coins`}
              aria-label="Search coins"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>

        {selectedCoins.length > 0 ? (
          <div className="mmt-picked">
            {selectedCoins.map((coin) => (
              <span key={coin.slug} className="mmt-pick">
                <span className="mmt-logo mmt-logo--sm" aria-hidden="true">
                  <CoinLogo slug={coin.slug} ticker={coin.ticker ?? coin.symbol} size="xs" />
                </span>
                {coinLabel(coin)}
                <button
                  className="mmt-pick__remove"
                  type="button"
                  aria-label={`Remove ${coinLabel(coin)}`}
                  onClick={() => toggle(coin.slug)}
                >
                  <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </span>
            ))}
            <button className="mmt-link" type="button" onClick={() => setSelected([])}>
              Clear all
            </button>
          </div>
        ) : null}

        <div className="mmt-coins" role="group" aria-labelledby="new-strategy-coins-label">
          {visibleCoins.map((coin) => {
            const checked = selected.includes(coin.slug);
            const ticker = coinTicker(coin);
            const label = coinLabel(coin);
            return (
              <button
                key={coin.slug}
                className="mmt-coin"
                type="button"
                role="checkbox"
                aria-checked={checked}
                title={label}
                disabled={!checked && selected.length >= MAX_STRATEGY_COINS}
                onClick={() => toggle(coin.slug)}
              >
                <span className="mmt-logo" aria-hidden="true">
                  <CoinLogo slug={coin.slug} ticker={coin.ticker ?? coin.symbol} size="sm" />
                </span>
                <span className="mmt-coin__text">
                  <span className="mmt-coin__name">{label}</span>
                  {ticker ? <span className="mmt-coin__ticker">{ticker}</span> : null}
                </span>
                <span className="mmt-coin__mark" aria-hidden="true">
                  <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
        {visibleCoins.length === 0 ? <p className="mmt-coins__none">No coin matches that search.</p> : null}
        {error ? <p className="cm-banner cm-banner--error">{error}</p> : null}
      </div>

      <footer className="mmt-foot">
        <p className="mmt-foot__note">
          Simulated results, not financial advice. These are standard rules, not tuned for profit.
        </p>
        <div className="mmt-foot__actions">
          <button className="mmt-btn" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="mmt-btn mmt-btn--primary"
            type="button"
            disabled={saving}
            onClick={() => void submit()}
          >
            Start strategy
            <svg className="mmt-i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </footer>
    </section>
  );
}
