import { PieChart, Pie, Cell } from 'recharts';
import { t } from '../../i18n';

interface Props {
  consumed: number;
  goal: number;
}

export function CalorieSummary({ consumed, goal }: Props) {
  const remaining = Math.max(0, goal - consumed);
  const over = consumed > goal ? consumed - goal : 0;
  const pct = goal > 0 ? Math.min(100, Math.round((consumed / goal) * 100)) : 0;

  const data = goal > 0
    ? [
        { value: Math.min(consumed, goal) },
        { value: remaining + over },
      ]
    : [{ value: 1 }];

  const color = consumed > goal ? '#f97316' : '#f97316';
  const bgColor = consumed > goal ? '#fecaca' : '#e2e8f0';

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 flex-shrink-0">
        <PieChart width={80} height={80}>
          <Pie data={data} cx={35} cy={35} innerRadius={26} outerRadius={36} startAngle={90} endAngle={-270} dataKey="value" strokeWidth={0}>
            <Cell fill={color} />
            <Cell fill={bgColor} />
          </Pie>
        </PieChart>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200">
          {pct}%
        </span>
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{consumed.toLocaleString()}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('food.ofGoal', { goal: goal.toLocaleString() })}
        </p>
        {over > 0 ? (
          <p className="text-xs text-orange-600 dark:text-orange-400 font-medium">{t('food.overGoal', { kcal: over })}</p>
        ) : (
          <p className="text-xs text-slate-400 dark:text-slate-500">{t('food.remaining', { kcal: remaining })}</p>
        )}
      </div>
    </div>
  );
}
