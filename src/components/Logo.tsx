interface LogoProps {
  variant?: "full" | "mark" | "wordmark";
  size?: "sm" | "md" | "lg" | "header";
  showTagline?: boolean;
  className?: string;
}

const sizes = {
  sm: { mark: 24, text: "text-base", tagline: "text-[9px]" },
  md: { mark: 32, text: "text-lg", tagline: "text-[10px]" },
  lg: { mark: 42, text: "text-xl", tagline: "text-xs" },
  header: { mark: 40, text: "text-[22px]", tagline: "text-[10px]" },
};

function TunnelMark({ size = 32 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/cryptomole-mark.svg"
      alt=""
      width={size}
      height={size}
      className="flex-shrink-0"
    />
  );
}

export function Logo({
  variant = "full",
  size = "md",
  showTagline = false,
  className = "",
}: LogoProps) {
  const s = sizes[size];

  if (variant === "mark") {
    return <TunnelMark size={s.mark} />;
  }

  if (variant === "wordmark") {
    return (
      <div className={`flex flex-col ${className}`}>
        <span className="cm-brand__word">
          crypto<span>mole</span>
        </span>
        {showTagline && (
          <span className={`${s.tagline} font-mono tracking-widest text-ui-muted uppercase`}>
            cryptomole.ai
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`cm-brand ${className}`}>
      <TunnelMark size={s.mark} />
      <div className="flex flex-col">
        <span className="cm-brand__word">
          crypto<span>mole</span>
        </span>
        {showTagline && (
          <span className={`${s.tagline} font-mono tracking-widest text-ui-muted uppercase`}>
            cryptomole.ai
          </span>
        )}
      </div>
    </div>
  );
}

export function LogoCaption({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[9px] font-mono tracking-widest uppercase ${className}`}>
      <span className="text-white">crypto</span>
      <span className="text-ui-accent">mole</span>
      <span className="text-ui-muted">.ai</span>
    </span>
  );
}
