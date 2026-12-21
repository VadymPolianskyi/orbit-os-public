import { Dumbbell, Waves, PersonStanding, Footprints, Mountain, Bike, CloudRain, Zap, Flower2, Activity, Swords } from 'lucide-react';
import type { ActivityType } from '../../types';

interface Props {
  type: ActivityType;
  size?: number;
}

export function ActivityIcon({ type, size = 18 }: Props) {
  const icons: Record<ActivityType, React.ReactNode> = {
    gym: <Dumbbell size={size} />,
    muaythai: <Swords size={size} />,
    surfing: <Waves size={size} />,
    running: <PersonStanding size={size} />,
    walking: <Footprints size={size} />,
    hiking: <Mountain size={size} />,
    cycling: <Bike size={size} />,
    swimming: <CloudRain size={size} />,
    hiit: <Zap size={size} />,
    yoga: <Flower2 size={size} />,
    other: <Activity size={size} />,
  };
  return <>{icons[type]}</>;
}
