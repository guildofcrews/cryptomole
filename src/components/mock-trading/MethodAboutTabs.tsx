"use client";

import { useState } from "react";
import { parseDefItem, type AboutTab } from "@/lib/mach/about-panel";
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

function TabBlocks({ tab }: { tab: AboutTab }) {
  if (tab.id === "calc" || tab.id === "set") {
    const items = tab.blocks.flatMap((block) => (block.type === "list" ? block.items : []));
    const defs = items.map(parseDefItem);
    if (items.length > 0 && defs.every(Boolean)) {
      const extras = tab.blocks.filter((block) => block.type !== "list");
      return (
        <>
          <div className={`cm-defs${tab.id === "calc" ? " cm-defs--2" : ""}`}>
            {defs.map((item) =>
              item ? (
                <div key={item.term} className="cm-def">
                  <div className="cm-def__head">
                    <span className="cm-def__term">{item.term}</span>
                    {item.tag ? <span className="cm-def__tag">{item.tag}</span> : null}
                  </div>
                  <p>
                    <Inline text={item.text} />
                  </p>
                </div>
              ) : null,
            )}
          </div>
          {extras.map((block, index) => (
            <Block key={index} block={block} />
          ))}
        </>
      );
    }
  }

  if (tab.id === "dec") {
    const items = tab.blocks.flatMap((block) => (block.type === "list" ? block.items : []));
    if (items.length > 0) {
      return (
        <>
          {items.map((item) => (
            <div key={item} className="cm-rule">
              <span className="cm-rule__text">
                <Inline text={item} />
              </span>
            </div>
          ))}
        </>
      );
    }
  }

  return (
    <>
      {tab.blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </>
  );
}

function Block({ block }: { block: SafeMarkdownBlock }) {
  if (block.type === "heading") {
    return (
      <h3 className="cm-about-details__heading">
        <Inline text={block.text} />
      </h3>
    );
  }
  if (block.type === "list") {
    return (
      <ul>
        {block.items.map((item, index) => (
          <li key={index}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p>
      <Inline text={block.text} />
    </p>
  );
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
        <TabBlocks tab={current} />
      </div>
    </div>
  );
}
