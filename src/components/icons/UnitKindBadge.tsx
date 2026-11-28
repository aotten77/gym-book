import { UnitKindIcon } from '@/components/icons/UnitKindIcon';
import type { CalendarUnitKind } from '@/domain/training-calendar';
import { cn } from '@/lib/utils';

interface UnitKindBadgeProps {
  kind: CalendarUnitKind;
  /** Auf einer erledigten (waldgrünen) Zeile: Fläche statt Tinte-Ring. */
  done?: boolean;
  className?: string;
}

/**
 * Das Zeichen einer Einheit im Kreis, 44 px mit 24-px-Icon - dieselbe Größe in
 * den Plan-Zeilen und im Jetzt-Sheet, damit beide gleich bleiben. Offen ist der
 * Ring Tinte, nie Limette: Limette gehört der einen Fläche „als Nächstes“.
 */
export function UnitKindBadge({ kind, done = false, className }: UnitKindBadgeProps) {
  return (
    <span
      aria-hidden="true"
      data-unit-badge=""
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
        done ? 'bg-success-contrast/15' : 'border-2 border-accent text-content',
        className,
      )}
    >
      <UnitKindIcon kind={kind} size={24} />
    </span>
  );
}
