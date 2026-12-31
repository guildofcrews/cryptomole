"use client";

import { useState } from "react";
import { aboutTabDisplay, type AboutTab } from "@/lib/mach/about-panel";
import { renderInlineMarkdown, type SafeMarkdownBlock } from "@/lib/safe-markdown";

function Inline({ text }: { text: string }) {
  return (
    <>
      {renderInlineMarkdown(text).map((part, index) =>
        part.bold ? <strong key={index}>{part.text}</strong> : <span key={index}>{part.text}</span>,
      )}
    </>
  );
}

function Prose({ paragraphs }: { paragraphs: string[] }) {
  return (
    <div className="mmt-prose">
      <span className="mmt-prose__icon">
        <svg
          className="mmt-i"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      </span>
      <div>
        {paragraphs.map((paragraph) => (
          <p key={paragraph}>
            <Inline text={paragraph} />
          </p>
        ))}
      </div>
    </div>
  );
}

function Rules({ items }: { items: string[] }) {
  return (
    <ol className="mmt-rules">
      {items.map((item) => (
        <li key={item}>
          <span>
            <Inline text={item} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function Terms({
  terms,
}: {
  terms: { term: string; tag: string | null; text: string }[];
}) {
  return (
    <dl className="mmt-terms">
      {terms.map((item) => (
        <div key={item.term} className="mmt-term">
          <dt>
            {item.term}
            {item.tag ? <span className="mmt-term__sub">{item.tag}</span> : null}
          </dt>
          <dd>
            <Inline text={item.text} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FallbackBlocks({ blocks }: { blocks: SafeMarkdownBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h3 key={index} className="cm-about-details__heading">
              <Inline text={block.text} />
            </h3>
          );
        }
        if (block.type === "list") {
          return <Rules key={index} items={block.items} />;
        }
        return (
          <p key={index}>
            <Inline text={block.text} />
          </p>
        );
      })}
    </>
  );
}

function TabBody({ tab }: { tab: AboutTab }) {
  const display = aboutTabDisplay(tab);
  if (display.kind === "prose") {
    return (
      <>
        <Prose paragraphs={display.paragraphs} />
        {display.rest.length > 0 ? <FallbackBlocks blocks={display.rest} /> : null}
      </>
    );
  }
  if (display.kind === "rules") {
    return (
      <>
        <Rules items={display.items} />
        {display.rest.length > 0 ? <FallbackBlocks blocks={display.rest} /> : null}
      </>
    );
  }
  if (display.kind === "terms") {
    return (
      <>
        <Terms terms={display.terms} />
        {display.rest.length > 0 ? <FallbackBlocks blocks={display.rest} /> : null}
      </>
    );
  }
  return <FallbackBlocks blocks={display.blocks} />;
}

export function MethodAboutTabs({ tabs }: { tabs: AboutTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "run");
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  if (!current) return null;

  return (
    <div className="cm-how">
      <div className="cm-how__head">
        How it works
        <div className="cm-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="cm-tab"
              role="tab"
              aria-selected={tab.id === current.id}
              onClick={() => setActive(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="cm-tabpanel" role="tabpanel">
        <TabBody tab={current} />
      </div>
    </div>
  );
}
