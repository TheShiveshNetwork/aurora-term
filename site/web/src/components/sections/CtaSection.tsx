import { Container } from "../ui";
import { AuroraButton } from "../ui/AuroraButton";
import { ChevronRight } from "lucide-react";
import GradientWaves from "../backgrounds/GradientWaves"

export function CtaSection() {
  return (
    <section className="py-20 text-center">
      <Container>
        <div className="relative h-[600px] flex flex-col items-center justify-center rounded-3xl border border-outline glow">
          <div className="absolute inset-0 z-[-1] rounded-3xl overflow-hidden">
            <GradientWaves />
          </div>
          <div className="relative z-10 flex w-full flex-col items-center justify-center px-6 py-12 pointer-events-auto">
            <h2 className="text-3xl font-semibold tracking-tight">Ready when you are.</h2>
            <p className="mx-auto mt-3 max-w-md text-[14px] text-on-surface-variant">
              Download the installer, open a folder, and ask Aurora to do the boring parts.
            </p>
            <div className="mt-8 flex justify-center">
              <AuroraButton href="/download">
                Get Aurora
                <ChevronRight size={16} className="ml-1" />
              </AuroraButton>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
