import { DIR_ANGLE, Direction, opposite, shortestAngle } from '../game/Direction';
import { SpawnPoint } from '../maps/MapData';
import { Maze } from '../maps/Maze';
import { Mover } from './Mover';

export class Player extends Mover {
  readonly spawn: SpawnPoint;
  desired: Direction | null = null;
  facing: Direction;
  moving = false;
  eatPause = 0;
  mouthPhase = 0;

  // Smooth visual animation properties
  visualAngle: number;
  turnStretch = 0; // 0..1 elastic squash on sharp turns
  turnedThisTick = false;

  constructor(spawn: SpawnPoint) {
    super(spawn.x, spawn.y, spawn.dir);
    this.spawn = spawn;
    this.facing = spawn.dir;
    this.visualAngle = DIR_ANGLE[spawn.dir];
  }

  reset(): void {
    this.teleport(this.spawn.x, this.spawn.y, this.spawn.dir);
    this.facing = this.spawn.dir;
    this.visualAngle = DIR_ANGLE[this.spawn.dir];
    this.desired = null;
    this.moving = false;
    this.eatPause = 0;
    this.turnStretch = 0;
    this.turnedThisTick = false;
  }

  update(dt: number, speed: number, maze: Maze): void {
    this.turnedThisTick = false;
    this.turnStretch *= Math.exp(-dt * 14);
    if (this.turnStretch < 0.01) this.turnStretch = 0;

    // Smooth visual rotation towards actual facing
    const targetAngle = DIR_ANGLE[this.facing];
    const diff = shortestAngle(this.visualAngle, targetAngle);
    this.visualAngle += diff * (1 - Math.exp(-dt * 26));

    if (this.eatPause > 0) {
      this.eatPause -= dt;
      this.moving = false;
      return;
    }

    if (this.desired !== null && this.desired === opposite(this.dir)) {
      if (this.dir !== this.desired) {
        this.turnStretch = 0.85;
        this.turnedThisTick = true;
      }
      this.dir = this.desired;
    }

    const bx = this.x;
    const by = this.y;
    const prevDir = this.dir;
    this.stepGrid(speed * dt, (c, r) => this.chooseAtCenter(c, r, maze), maze.width, maze.isCube);
    this.moving = this.x !== bx || this.y !== by || this.crossedThisTick !== null;

    if (this.crossedThisTick) {
      this.facing = this.dir;
      this.visualAngle = DIR_ANGLE[this.facing];
    } else if (this.dir !== prevDir) {
      this.turnStretch = 1;
      this.turnedThisTick = true;
    }

    if (this.moving) {
      this.facing = this.dir;
      this.mouthPhase += dt * 15.5;
    }
  }

  private chooseAtCenter(c: number, r: number, maze: Maze): boolean {
    const d = this.desired;
    if (d !== null && maze.isPassableDir(c, r, d, false)) {
      this.dir = d;
    }
    return maze.isPassableDir(c, r, this.dir, false);
  }
}
