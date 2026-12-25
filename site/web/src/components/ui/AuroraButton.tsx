import { Color, Mesh, Program, Renderer, Triangle } from "ogl";
import { type ReactNode, useEffect, useRef } from "react";
import "./AuroraButton.css";

const RADIUS = 16;
const PROXIMITY = 250;
const LINE_COLOR = "#9bc1ff";
const BASE_COLOR = "#16223B";
const SHINE_SIZE = (10 * Math.PI) / 180;
const SHINE_FADE = (40 * Math.PI) / 180;
const FULL_TURN = Math.PI * 2;

const PAD = 20;

const VERT = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const FRAG = `#version 300 es
precision highp float;

uniform vec2 uCenter;
uniform vec2 uHalfSize;
uniform float uRadius;
uniform float uAngle;
uniform float uPx;
uniform vec3 uLineColor;
uniform vec3 uBaseColor;
uniform float uIntensity;
uniform float uShineSize;
uniform float uShineFade;
uniform float uThickness;
uniform float uBaseWidth;

out vec4 fragColor;

float sdRoundedRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float shapeSDF(vec2 p) { return sdRoundedRect(p, uHalfSize, uRadius); }

float gaussianLine(float d, float sigma) {
  float x = d / (sigma + 1e-6);
  float k = mix(1.0, 1.6, smoothstep(0.0, 1.5, x));
  return exp(-k * x * x);
}

void main() {
  vec2 p = gl_FragCoord.xy - uCenter;
  float d = shapeSDF(p);
  vec2 L = vec2(cos(uAngle), sin(uAngle));

  float base = (1.0 - smoothstep(0.0, uBaseWidth, abs(d))) * 0.45;

  vec2 nEll = normalize(p / (uHalfSize * uHalfSize) + 1e-6);
  float phi = acos(clamp(abs(dot(nEll, L)), 0.0, 1.0));
  float rim = 1.0 - smoothstep(uShineSize - uShineFade, uShineSize + uShineFade + 1e-4, phi);
  float line = gaussianLine(d, uThickness);
  float edgeClamp = 1.0 - smoothstep(0.5 * uPx, 3.0 * uPx, abs(d));
  float hi = line * rim * edgeClamp * uIntensity;

  vec3 col = uBaseColor * base + uLineColor * hi;
  float a = clamp(base + hi, 0.0, 1.0);
  fragColor = vec4(col, a);
}
`;

/** Draws a shine on the rim of the button that follows the mouse. Returns the cleanup. */
function drawShine(button: HTMLElement, container: HTMLElement): () => void {
  const dpr = window.devicePixelRatio || 1;
  const renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: true, dpr });
  const { gl } = renderer;
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const geometry = new Triangle(gl);
  delete geometry.attributes.uv;
  const program = new Program(gl, {
    vertex: VERT,
    fragment: FRAG,
    uniforms: {
      uCenter: { value: [0, 0] },
      uHalfSize: { value: [1, 1] },
      uRadius: { value: 0 },
      uAngle: { value: 0 },
      uPx: { value: dpr },
      uLineColor: { value: new Color(LINE_COLOR) },
      uBaseColor: { value: new Color(BASE_COLOR) },
      uIntensity: { value: 0 },
      uShineSize: { value: SHINE_SIZE },
      uShineFade: { value: SHINE_FADE },
      uThickness: { value: dpr },
      uBaseWidth: { value: dpr },
    },
  });
  const mesh = new Mesh(gl, { geometry, program });
  container.appendChild(gl.canvas);

  let angle = 2.4;
  let targetAngle = angle;
  let brightness = 0;
  let targetBrightness = 0;
  let frame = 0;
  let lastTime = 0;

  const draw = (time: number) => {
    const seconds = Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    const turn = ((targetAngle - angle + Math.PI * 3) % FULL_TURN) - Math.PI;
    angle += turn * (1 - Math.exp(-seconds * 7));
    brightness += (targetBrightness - brightness) * (1 - Math.exp(-seconds * 8));
    program.uniforms.uAngle.value = angle;
    program.uniforms.uIntensity.value = brightness;
    renderer.render({ scene: mesh });
    // At rest the picture stays the same, so it needs no more frames.
    frame = targetBrightness > 0 || brightness > 0.001 ? requestAnimationFrame(draw) : 0;
  };
  const wake = () => {
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(draw);
  };

  const resize = () => {
    const { width, height } = button.getBoundingClientRect();
    renderer.setSize(width + PAD * 2, height + PAD * 2);
    program.uniforms.uCenter.value = [(PAD + width / 2) * dpr, (PAD + height / 2) * dpr];
    program.uniforms.uHalfSize.value = [(width / 2) * dpr, (height / 2) * dpr];
    program.uniforms.uRadius.value = Math.min(RADIUS, width / 2, height / 2) * dpr;
    wake();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(button);

  const followPointer = ({ clientX, clientY }: PointerEvent) => {
    const { left, right, top, bottom, width, height } = button.getBoundingClientRect();
    const x = clientX - (left + width / 2);
    const y = top + height / 2 - clientY;
    const distance = Math.hypot(
      Math.max(left - clientX, 0, clientX - right),
      Math.max(top - clientY, 0, clientY - bottom),
    );
    targetAngle =
      distance === 0
        ? Math.atan2(2 / height, -2 / width) + (x / width) * 0.6 + (y / height) * 0.3
        : Math.atan2(y, x);
    const closeness = Math.max(0, 1 - distance / PROXIMITY);
    targetBrightness = closeness * closeness * (3 - 2 * closeness);
    if (targetBrightness > 0) wake();
  };
  window.addEventListener("pointermove", followPointer);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener("pointermove", followPointer);
    gl.canvas.remove();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}

interface AuroraButtonProps {
  children: ReactNode;
  href: string;
  external?: boolean;
}

export function AuroraButton({ children, href, external }: AuroraButtonProps) {
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const shineRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!buttonRef.current || !shineRef.current) return;
    try {
      return drawShine(buttonRef.current, shineRef.current);
    } catch (error) {
      console.warn("The button has no shine without WebGL:", error);
    }
  }, []);

  return (
    <a
      ref={buttonRef}
      href={href}
      {...(external && { target: "_blank", rel: "noreferrer" })}
      className="aurora-button"
    >
      <span ref={shineRef} className="aurora-button__shine" aria-hidden="true" />
      <span className="aurora-button__label">{children}</span>
    </a>
  );
}
