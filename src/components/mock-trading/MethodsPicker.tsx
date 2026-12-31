"use client";

import type { ReactNode } from "react";
import { methodSummary, type MethodAbout } from "@/lib/mach/about-view";
import { aboutGlance, aboutTabs } from "@/lib/mach/about-panel";
import { methodSteps } from "@/lib/mach/about-view";
import {
  METHOD_PICKER_VIEW_SIZE,
  visibleMethodIds,
} from "@/lib/trading/method-ranks";
import { googleSignInHref } from "@/lib/auth/header";
import { MethodAboutTabs } from "./MethodAboutTabs";
import { MethodIcon } from "./MethodIcon";

export type PickerMethod = {
  id: string;
  name: string;
  description: string | null;
  about?: MethodAbout;
  followerCount?: number;
  return30d?: number | null;
};

type View = "popular" | "results" | "all";

export function MethodsPicker({
  methods,
  selectedId,
  onSelect,
  view,
  onViewChange,
  query,
  onQueryChange,
  expanded,
  onExpandedChange,
  signedIn,
  onStartStrategy,
  children,
}: {
  methods: PickerMethod[];
  selectedId: string;
  onSelect: (id: string) => void;
  view: View;
  onViewChange: (view: View) => void;
  query: string;
  onQueryChange: (value: string) => void;
  expanded: boolean;
  onExpandedChange: (value: boolean) => void;
  signedIn: boolean;
  onStartStrategy: (methodId: string) => void;
  children?: ReactNode;
}) {
  const selected = methods.find((method) => method.id === selectedId) ?? methods[0];
  const visibleIds = visibleMethodIds({
    methods,
    view,
    query,
    selectedId: selected?.id ?? null,
    expanded,
  });
  const visible = visibleIds
    .map((id) => methods.find((method) => method.id === id))
    .filter((method): method is PickerMethod => Boolean(method));
  const searching = query.trim().length > 0;
  const caption = searching
    ? `${visible.length} of ${methods.length} match`
    : view === "results"
      ? "Best mock results, last 30 days"
      : view === "all" || expanded
        ? `All ${methods.length} methods`
        : "Most followed on Crypto Mole";

  return (
    <section className="cm-section cm-section--methods" id="methods" tabIndex={-1}>
      <div className="cm-methods__head">
        <div className="cm-section__title">
          <h2 className="cm-h2">Methods</h2>
          <span className="cm-sub">Pick one to see exactly how it trades</span>
        </div>
        <label className="cm-field">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            aria-label="Search methods"
            placeholder={`Search ${methods.length} methods`}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </label>
      </div>

      <div className="cm-methods__bar">
        <div className="cm-views" role="group" aria-label="Which methods to show">
          <button
            type="button"
            className="cm-view"
            aria-pressed={!searching && view === "popular" && !expanded}
            onClick={() => {
              onViewChange("popular");
              onExpandedChange(false);
              onQueryChange("");
            }}
          >
            Most popular<span>{METHOD_PICKER_VIEW_SIZE}</span>
          </button>
          <button
            type="button"
            className="cm-view"
            aria-pressed={!searching && view === "results" && !expanded}
            onClick={() => {
              onViewChange("results");
              onExpandedChange(false);
              onQueryChange("");
            }}
          >
            Top results<span>30 days</span>
          </button>
          <button
            type="button"
            className="cm-view"
            aria-pressed={!searching && (view === "all" || expanded)}
            onClick={() => {
              onViewChange("all");
              onExpandedChange(true);
              onQueryChange("");
            }}
          >
            All methods<span>{methods.length}</span>
          </button>
        </div>
        <span className="cm-mono">{caption}</span>
      </div>

      <div className="cm-methodgrid" role="group" aria-label="Method">
        {visible.map((method) => {
          const selectedCard = method.id === selected?.id;
          return (
            <button
              key={method.id}
              type="button"
              className={`cm-method${selectedCard ? " is-selected" : ""}`}
              aria-pressed={selectedCard}
              onClick={() => onSelect(method.id)}
            >
              <span className="cm-method__icon">
                <MethodIcon methodId={method.id} />
              </span>
              <span className="cm-method__body">
                <span className="cm-method__name">{method.name}</span>
                <span className="cm-method__desc">
                  {methodSummary(method.about, method.description)}
                </span>
              </span>
              <span className="cm-method__check">
                <svg
                  role="img"
                  aria-label="Selected"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12 5 5 9-10" />
                </svg>
              </span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="cm-methods__none">No method matches that search.</p>
      ) : null}

      {!searching && methods.length > METHOD_PICKER_VIEW_SIZE ? (
        <div className="cm-methods__more">
          <button
            type="button"
            className="cm-btn cm-btn--sm cm-btn--solid"
            onClick={() => {
              if (view === "all" || expanded) {
                onViewChange("popular");
                onExpandedChange(false);
              } else {
                onExpandedChange(true);
              }
            }}
          >
            {view === "all" || expanded
              ? "Show most popular"
              : `Show all ${methods.length} methods`}
          </button>
        </div>
      ) : null}

      {selected ? (
        <SelectedMethodPanel
          method={selected}
          signedIn={signedIn}
          onStartStrategy={onStartStrategy}
        />
      ) : null}
      {children}
    </section>
  );
}

function SelectedMethodPanel({
  method,
  signedIn,
  onStartStrategy,
}: {
  method: PickerMethod;
  signedIn: boolean;
  onStartStrategy: (methodId: string) => void;
}) {
  const steps = methodSteps(method.about, method.id);
  const glance = aboutGlance(method.about, method.id);
  const tabs = aboutTabs(method.about);
  const limits = method.about?.limits ?? [];

  return (
    <div className="cm-panel">
      <div className="cm-panel__head">
        <div className="cm-panel__id">
          <span className="cm-panel__icon">
            <MethodIcon methodId={method.id} size={24} />
          </span>
          <div>
            <div className="cm-eyebrow">Selected method</div>
            <div className="cm-panel__title">{method.name}</div>
          </div>
        </div>
        {signedIn ? (
          <button
            type="button"
            className="cm-btn cm-btn--sm cm-btn--primary"
            onClick={() => onStartStrategy(method.id)}
          >
            <svg
              aria-hidden="true"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            New {method.name} strategy
          </button>
        ) : (
          <a href={googleSignInHref("/mock-trading")} className="cm-btn cm-btn--sm cm-btn--primary">
            Sign in to start
          </a>
        )}
      </div>

      {steps.length > 0 ? (
        <div className="cm-flow">
          {steps.map((step, index) => (
            <div key={`${step.title}-${index}`} className="cm-flow__pair">
              {index > 0 ? (
                <span className="cm-flow__arrow" aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </span>
              ) : null}
              <div className="cm-flowstep">
                <div className="cm-flowstep__head">
                  <span className="cm-flowstep__num">{index + 1}</span>
                  {step.title}
                </div>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      ) : methodSummary(method.about, method.description) ? (
        <p className="cm-lede" style={{ marginTop: 0 }}>
          {methodSummary(method.about, method.description)}
        </p>
      ) : null}

      {glance.length > 0 ? (
        <div>
          <div className="cm-eyebrow">The rules at a glance</div>
          <div className="cm-glance">
            {glance.map((tile) => (
              <div key={tile.label} className="cm-glance__item">
                <div className="cm-glance__label">{tile.label}</div>
                <div
                  className={`cm-glance__value${tile.tone === "up" ? " is-up" : ""}${
                    tile.tone === "down" ? " is-down" : ""
                  }`}
                >
                  {tile.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tabs.length > 0 ? <MethodAboutTabs key={method.id} tabs={tabs} /> : null}

      {limits.length > 0 ? (
        <div className="cm-callout">
          <div className="cm-callout__title">
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16.5v.5" />
            </svg>
            Good to know
          </div>
          <ul>
            {limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
