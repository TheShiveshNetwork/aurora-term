import { useEffect, useRef } from "react";
import type { GitCommit } from "../../lib/ipc";
import { LANE_WIDTH, ROW_HEIGHT, type CommitBounds, type CommitGraph } from "./commitGraph";

const DOT_RADIUS = 2.5;
const LINE_WIDTH = 1.5;
const LINE_ALPHA = 0.65;

interface GraphCanvasProps {
  commits: GitCommit[];
  graph: CommitGraph;
  bounds: Map<string, CommitBounds>;
  width: number;
  height: number;
  /** Whether the lanes go on through the rows of a commit's files. */
  hasFullLanes: boolean;
}

export function GraphCanvas({ commits, graph, bounds, width, height, hasFullLanes }: GraphCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scale = window.devicePixelRatio || 1;

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    drawEdges(context, commits, graph, bounds, hasFullLanes);
    drawDots(context, commits, graph, bounds);
  }, [commits, graph, bounds, width, height, scale, hasFullLanes]);

  return (
    <canvas
      ref={canvasRef}
      width={width * scale}
      height={height * scale}
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width, height }}
    />
  );
}

const laneX = (lane: number) => (lane + 0.5) * LANE_WIDTH;

function drawEdges(
  context: CanvasRenderingContext2D,
  commits: GitCommit[],
  { nodes }: CommitGraph,
  bounds: Map<string, CommitBounds>,
  hasFullLanes: boolean,
) {
  context.lineWidth = LINE_WIDTH;
  context.globalAlpha = LINE_ALPHA;
  const line = (color: string, x: number, fromY: number, toY: number) => {
    context.beginPath();
    context.strokeStyle = color;
    context.moveTo(x, fromY);
    context.lineTo(x, toY);
    context.stroke();
  };

  for (const commit of commits) {
    const from = bounds.get(commit.hash);
    const node = nodes.get(commit.hash);
    if (!from || !node) continue;

    for (const parent of commit.parents) {
      const to = bounds.get(parent);
      const parentNode = nodes.get(parent);
      if (!to || !parentNode) continue;
      const x = laneX(node.lane);
      const parentX = laneX(parentNode.lane);

      if (hasFullLanes) line(node.color, x, from.top, node.lane === 0 ? from.bottom : from.center);

      if (node.lane === parentNode.lane) {
        line(parentNode.color, x, from.center, to.center);
      } else {
        // The main lane turns off just before the parent, the others at once.
        const curveY = node.lane === 0 ? to.center - ROW_HEIGHT * 0.4 : from.center + ROW_HEIGHT * 0.4;
        context.beginPath();
        context.strokeStyle = node.color;
        context.moveTo(x, from.center);
        context.bezierCurveTo(x, curveY, parentX, curveY, parentX, to.center);
        context.stroke();
      }

      if (hasFullLanes) line(parentNode.color, parentX, to.top, to.bottom);
    }
  }
}

function drawDots(
  context: CanvasRenderingContext2D,
  commits: GitCommit[],
  { nodes, currentBranch }: CommitGraph,
  bounds: Map<string, CommitBounds>,
) {
  for (const { hash } of commits) {
    const node = nodes.get(hash);
    const position = bounds.get(hash);
    if (!node || !position) continue;
    const x = laneX(node.lane);
    const isHead = node.branches.includes(currentBranch);

    if (isHead) {
      context.beginPath();
      context.arc(x, position.center, DOT_RADIUS + 2.5, 0, Math.PI * 2);
      context.strokeStyle = node.color;
      context.lineWidth = 0.8;
      context.globalAlpha = 0.2;
      context.stroke();
    }
    context.beginPath();
    context.arc(x, position.center, isHead ? DOT_RADIUS + 0.5 : DOT_RADIUS, 0, Math.PI * 2);
    context.fillStyle = node.color;
    context.globalAlpha = isHead ? 1 : 0.85;
    context.fill();
  }
}
