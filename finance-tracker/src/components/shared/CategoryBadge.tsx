import type { Category } from '../../types';

interface Props {
  category: Category | undefined;
  size?: 'sm' | 'md';
}

export function CategoryBadge({ category, size = 'sm' }: Props) {
  if (!category) return null;
  const textSize = size === 'sm' ? 'text-xs' : 'text-sm';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${textSize} font-medium`}
      style={{ backgroundColor: category.color + '20', color: category.color }}
    >
      {category.icon && <span>{category.icon}</span>}
      {category.name}
    </span>
  );
}
