import LightStrands from "../backgrounds/LightStrands";
import WarpText from "../ui/WarpText";
import { VideoPlayer } from "../ui/VideoPlayer";

const DEMO_WIDTH = 1920;
const DEMO_HEIGHT = 1032;

export function HeroSection() {
  return (
    <section className="relative min-h-svh md:min-h-[800px]">
      <div className="absolute inset-x-0 top-0 h-full">
        <LightStrands />
      </div>
      <div className="relative z-10">
        <div className="h-[400px] pt-20">
          <WarpText
            text="Aurora"
            color="#f8f5ff"
            warpStrength={0.08}
            warpScale={1.7}
            speed={0.55}
            pointerInfluence={0.42}
            pointerStrength={0.38}
            refraction={0.018}
            ripple
            fontSize={116}
            fontWeight={800}
            style={{ height: '320px' }}
            fontFamily="inherit"
            letterSpacing={-0.06}
            lineHeight={0.9}
          />
        </div>
        <div className="mx-auto w-full max-w-6xl px-6 pb-16">
          <VideoPlayer
            src="/aurora-terminal-demo.v2.mp4"
            width={DEMO_WIDTH}
            height={DEMO_HEIGHT}
            className="w-full shadow-[0_0_80px_rgba(79,140,255,0.08)]"
          />
        </div>
      </div>
    </section>
  );
}
