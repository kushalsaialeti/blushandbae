import type { CategoryIcon as IconName } from '@bb/shared';
import {
  Baby,
  Cake,
  Crown,
  Flame,
  Flower,
  Gem,
  Gift,
  Glasses,
  Heart,
  Leaf,
  Package,
  Palette,
  Ribbon,
  Scissors,
  Shirt,
  Sparkles,
  Star,
  Watch,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<IconName, LucideIcon> = {
  sparkles: Sparkles,
  gem: Gem,
  heart: Heart,
  gift: Gift,
  flower: Flower,
  star: Star,
  crown: Crown,
  ribbon: Ribbon,
  shirt: Shirt,
  watch: Watch,
  glasses: Glasses,
  palette: Palette,
  scissors: Scissors,
  package: Package,
  baby: Baby,
  cake: Cake,
  flame: Flame,
  leaf: Leaf,
};

/** A category's icon (decorative: the category name always sits next to it). */
export function CategoryIcon({ name, size = 16 }: { name: IconName | null; size?: number }) {
  if (!name) return null;
  const Icon = ICONS[name];
  return <Icon aria-hidden size={size} strokeWidth={1.6} />;
}
