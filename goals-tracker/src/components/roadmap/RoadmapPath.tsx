import { buildSegmentD, frontierIndex, type NodePoint } from '../../hooks/useRoadmapLayout';
import { GoalNode } from './GoalNode';
import { AddGoalGhostNode } from './AddGoalGhostNode';
import { useTheme } from '../../hooks/useTheme';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';

interface Props {
  goals: RoadmapGoal[];
  positions: NodePoint[];
  ghostPosition: NodePoint;
  selectedId: string | null;
  onClickGoal: (id: string) => void;
  dragHandlers: (id: string) => NonNullable<React.ComponentProps<typeof GoalNode>['dragHandlers']>;
  draggingId: string | null;
  onAddGoal: () => void;
}

function RoadmapEdges({ positions, frontier, isDark }: { positions: NodePoint[]; frontier: number; isDark: boolean }) {
  const mutedStroke = isDark ? '#334155' : '#e2e8f0';
  const accent = '#8b5cf6';

  return (
    <>
      <defs>
        {positions.slice(0, -1).map((_, i) =>
          i + 1 === frontier ? (
            <linearGradient
              key={`grad-${i}`}
              id={`roadmap-frontier-grad-${i}`}
              gradientUnits="userSpaceOnUse"
              x1={positions[i].x}
              y1={positions[i].y}
              x2={positions[i + 1].x}
              y2={positions[i + 1].y}
            >
              <stop offset="0%" stopColor={accent} />
              <stop offset="100%" stopColor={mutedStroke} />
            </linearGradient>
          ) : null
        )}
      </defs>
      {positions.slice(0, -1).map((p0, i) => {
        const p1 = positions[i + 1];
        const d = buildSegmentD(p0, p1);
        if (i + 1 < frontier) {
          return (
            <path key={i} d={d} fill="none" stroke={accent} strokeWidth={4} strokeLinecap="round" className="transition-[d] duration-300 ease-in-out" />
          );
        }
        if (i + 1 === frontier) {
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={`url(#roadmap-frontier-grad-${i})`}
              strokeWidth={4}
              strokeLinecap="round"
              className="transition-[d] duration-300 ease-in-out"
            />
          );
        }
        return (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={mutedStroke}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray="2 11"
            className="transition-[d] duration-300 ease-in-out"
          />
        );
      })}
    </>
  );
}

export function RoadmapPath({ goals, positions, ghostPosition, selectedId, onClickGoal, onAddGoal, dragHandlers, draggingId }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const allPositions = [...positions, ghostPosition];
  const frontier = frontierIndex(goals.map((g) => g.status));

  return (
    <>
      <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ overflow: 'visible' }}>
        <RoadmapEdges positions={allPositions} frontier={frontier} isDark={isDark} />
      </svg>
      {goals.map((goal, i) => (
        <GoalNode
          key={goal.id}
          goal={goal}
          x={positions[i].x}
          y={positions[i].y}
          isFrontier={i === frontier}
          selected={goal.id === selectedId}
          index={i}
          onClick={() => onClickGoal(goal.id)}
          dragHandlers={dragHandlers(goal.id)}
          dragging={draggingId === goal.id}
        />
      ))}
      <AddGoalGhostNode x={ghostPosition.x} y={ghostPosition.y} onClick={onAddGoal} />
    </>
  );
}
