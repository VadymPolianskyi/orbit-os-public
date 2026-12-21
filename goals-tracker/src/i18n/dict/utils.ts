import { defineDict } from '../lang';

// Labels built outside components: priority levels, due-date badges.
export default defineDict(
  {
    'utils.importance.low': 'Low',
    'utils.importance.medium': 'Medium',
    'utils.importance.high': 'High',
    'utils.importance.urgent': 'Urgent',
    'utils.due.today': 'Due today',
    'utils.due.overdue': '{days}d overdue',
    'utils.due.inDays': 'Due in {days}d',
  },
  {
    'utils.importance.low': 'Baixa',
    'utils.importance.medium': 'Média',
    'utils.importance.high': 'Alta',
    'utils.importance.urgent': 'Urgente',
    'utils.due.today': 'Vence hoje',
    'utils.due.overdue': '{days}d de atraso',
    'utils.due.inDays': 'Vence em {days}d',
  },
);
