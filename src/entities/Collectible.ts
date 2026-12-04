export interface FruitInfo {
  name: string;
  points: number;
}

export interface ActiveFruit extends FruitInfo {
  x: number;
  y: number;
  timer: number;
}

export function fruitForLevel(level: number): FruitInfo {
  if (level <= 1) return { name: 'cherry', points: 100 };
  if (level === 2) return { name: 'strawberry', points: 300 };
  if (level <= 4) return { name: 'orange', points: 500 };
  if (level <= 6) return { name: 'apple', points: 700 };
  if (level <= 8) return { name: 'melon', points: 1000 };
  if (level <= 10) return { name: 'galaxian', points: 2000 };
  if (level <= 12) return { name: 'bell', points: 3000 };
  return { name: 'key', points: 5000 };
}
