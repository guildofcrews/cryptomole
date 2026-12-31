export type MethodAboutStep = {
  title: string;
  text: string;
};

export type MethodAbout = {
  summary: string;
  steps: MethodAboutStep[];
  details: string | null;
  limits: string[];
  live: boolean;
};

export const LOCKSTEP_FALLBACK_STEPS: MethodAboutStep[] = [
  { title: "Compare", text: "Lockstep compares each coin you pick with a basket of majors." },
  { title: "Diverge", text: "When the coin and the basket diverge, it opens a mock trade." },
  { title: "Track", text: "Every trade uses a pretend $1,000, after fees of 0.10% per side." },
];

export function methodSummary(
  about: MethodAbout | undefined,
  description: string | null | undefined,
): string {
  return about?.summary || description || "";
}

export function methodSteps(
  about: MethodAbout | undefined,
  methodId?: string,
): MethodAboutStep[] {
  if (about?.live && about.steps.length >= 2) return about.steps.slice(0, 4);
  if (!methodId || methodId === "lockstep") return LOCKSTEP_FALLBACK_STEPS;
  return [];
}
