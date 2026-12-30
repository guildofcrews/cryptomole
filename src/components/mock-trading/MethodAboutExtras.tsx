import type { MethodAbout } from "@/lib/mach/about-view";
import { SafeMarkdown } from "./SafeMarkdown";

export function MethodAboutExtras({ about }: { about: MethodAbout | undefined }) {
  if (!about?.live) return null;

  return (
    <>
      {about.details ? (
        <details className="cm-about">
          <summary>How it works</summary>
          <SafeMarkdown source={about.details} />
        </details>
      ) : null}
      {about.limits.length > 0 ? (
        <div className="cm-about-limits">
          <div className="cm-about-limits__title">Good to know</div>
          <ul>
            {about.limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
