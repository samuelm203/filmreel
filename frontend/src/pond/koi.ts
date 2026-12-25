import { inside, move, type Point, type Rect } from './geometry'
import { BODY, KoiFigure, LENGTH, type Plot, SIZE, type Variety } from './koi-figure'

export interface Pond {
  width: number
  height: number
  /** Koi stay below this line. */
  top: number
  /** Texts that koi swim around. */
  obstacles: Rect[]
}

/** The head keeps this distance, which leaves room for fins, tail and shadow. */
export const CLEARANCE = 22

/** How far past the edge koi may swim, so they can leave and come back. */
const OUTSIDE = LENGTH * SIZE + CLEARANCE

const LOOK_AHEAD = 52

/** Koi turn in wide bends. A tighter one would fold the body. */
const BEND_RADIUS = 32
const SLOW_TURN = 0.2
const MAX_BEND = 1.6
/** With its nose at a text it may turn on the spot, or it would never get away. */
const STUCK_TURN = 0.9
/** In a corner it paddles back this fast until it has room for a bend, at least and at most this long. */
const BACK_SPEED = 6
const BACK_TIME = 3.5
const LONGEST_BACK_TIME = 30
/** It also paddles back after pushing against a text or the bank for this long. */
const PATIENCE = 4
/** How far the tail may turn aside with every step back, to slide along what is behind it. */
const TAIL_TURN = 1.2
const GOAL_TIME = 24

/** How many of the goals are in view. The others may be outside, to get around the texts. */
const GOALS_IN_VIEW = 0.9

/** Koi start to give way to each other at this distance. */
const PERSONAL_SPACE = 60

/**
 * How hard a koi beats its tail and for how long. Most of the time it alternates the first two. It
 * always beats hard enough to move on, also when it glides or rests.
 */
const PACES = {
  stroke: { effort: 1, time: [1.2, 2.4] },
  glide: { effort: 0.6, time: [1.5, 3] },
  rest: { effort: 0.3, time: [1.5, 2.5] },
  dash: { effort: 1.9, time: [0.5, 0.8] },
}

export const isFree = (point: Point, pond: Pond) =>
  point.x > -OUTSIDE &&
  point.x < pond.width + OUTSIDE &&
  point.y > pond.top + CLEARANCE &&
  point.y < pond.height + OUTSIDE &&
  !pond.obstacles.some((rect) => inside(point, rect, CLEARANCE))

export class Koi {
  /** The path of the head, newest point first. The body follows exactly this path. */
  private trail: Point[]
  private head: Point
  private heading: number
  private turning = 0
  private goal: Point
  private goalAge = 0
  /** The koi it keeps company for a while, and on which side. */
  private leader?: Koi
  private side: 1 | -1 = 1
  /** Another koi is close in front, so it slows down. */
  private blocked = false
  /** A text or the bank is right in front. */
  private stuck = false
  /** For how long it has been stuck. Swimming freely makes up for it. */
  private stuckTime = 0
  /** The way it turns to get out when it is stuck and cannot bend further: -1, 1 or 0. */
  private detour = 0
  /** For how long it still paddles back at most. */
  private backing = 0

  private pace: keyof typeof PACES = 'glide'
  private paceLeft: number
  private effort = 0.5
  private speed: number
  /** Where in the beat of the tail it is. */
  private stroke: number
  private readonly cruise: number
  private readonly figure: KoiFigure

  private pond: Pond
  private readonly random: () => number

  constructor(pond: Pond, variety: Variety, random: () => number = Math.random) {
    this.pond = pond
    this.random = random
    this.cruise = 10 + random() * 3.5
    this.speed = this.cruise * 0.7
    this.paceLeft = random() * 2
    this.stroke = random() * Math.PI * 2
    this.figure = new KoiFigure(variety, random() < 0.5 ? 1 : -1)
    this.heading = random() * Math.PI * 2
    this.head = this.findSpot()
    this.goal = this.findGoal()
    this.trail = this.straightTrail()
  }

  /** Keeps swimming where it is, unless a text has moved on top of it. */
  setPond(pond: Pond) {
    this.pond = pond
    this.goal = this.findGoal()
    this.leader = undefined
    if ([this.head, ...this.trail].every((point) => isFree(point, pond))) return
    this.backing = 0
    this.stuckTime = 0
    this.head = this.findSpot()
    this.trail = this.straightTrail()
  }

  /** Swims on and returns the place of a strong beat of the tail, which stirs the water. */
  swim(seconds: number, school: Koi[] = []): Point | undefined {
    const kicked = this.changePace(seconds)
    this.chooseGoal(seconds, school)
    this.steer(seconds, school)

    this.effort += (PACES[this.pace].effort - this.effort) * (1 - Math.exp(-3 * seconds))
    const target = this.cruise * 1.5 * this.effort * (this.blocked ? 0.25 : this.keepUp())
    this.speed += (target - this.speed) * (1 - Math.exp(-0.9 * seconds))
    this.stroke += seconds * (1.2 + 4.5 * this.effort)

    if (this.backing > 0) {
      this.backing -= seconds
      this.paddleBack(BACK_SPEED * seconds)
      // The bend at the front gets shorter, so the head has to straighten with it.
      this.heading -= Math.sign(this.bend) * Math.max(0, Math.abs(this.bend) - MAX_BEND)
      if (this.backing < LONGEST_BACK_TIME - BACK_TIME && this.hasRoomToTurn()) this.backing = 0
      if (this.backing <= 0) {
        // The old goal would lead it straight back into the corner.
        this.leader = undefined
        this.goal = this.findGoal()
        this.goalAge = 0
      }
      return kicked ? this.trail[BODY] : undefined
    }
    const next = move(this.head, this.heading, this.speed * seconds)
    this.stuck = !isFree(next, this.pond)
    this.stuckTime = Math.max(0, this.stuckTime + (this.stuck ? seconds : -seconds))
    if (this.stuckTime > PATIENCE) this.paddleOut()
    if (!this.stuck) {
      this.head = next
      const last = this.trail[0]
      if (Math.hypot(next.x - last.x, next.y - last.y) >= SIZE) {
        this.trail.unshift(move(last, Math.atan2(next.y - last.y, next.x - last.x), SIZE))
        this.trail.length = LENGTH
      }
    } else {
      this.speed *= 0.8
    }
    return kicked ? this.trail[BODY] : undefined
  }

  private paddleOut() {
    this.stuckTime = 0
    this.backing = LONGEST_BACK_TIME
  }

  /** Whether it can swim most of a half circle to one of the sides. */
  private hasRoomToTurn(): boolean {
    const step = 0.15
    return [-1, 1].some((side) => {
      let point = this.head
      for (let turn = 0; turn < Math.PI * 0.75; turn += step) {
        point = move(point, this.heading + side * turn, step * BEND_RADIUS)
        if (!isFree(point, this.pond)) return false
      }
      return true
    })
  }

  /** Backwards along the path of its body, as long as there is room behind the tail. */
  private paddleBack(distance: number) {
    const [first, second] = this.trail
    const gap = Math.hypot(first.x - this.head.x, first.y - this.head.y)
    if (gap > distance) {
      this.head = move(this.head, Math.atan2(first.y - this.head.y, first.x - this.head.x), distance)
      return
    }
    const [before, last] = this.trail.slice(-2)
    const end = this.placeBehind(last, Math.atan2(last.y - before.y, last.x - before.x))
    if (!end) {
      this.backing = 0
      return
    }
    this.trail = [...this.trail.slice(1), end]
    const angle = Math.atan2(second.y - first.y, second.x - first.x)
    this.head = move(first, angle, Math.min(SIZE, distance - gap))
  }

  /** The free place for the end of the tail that is closest to straight on, if there is one. */
  private placeBehind(last: Point, straight: number): Point | undefined {
    for (let turn = 0; turn <= TAIL_TURN; turn += 0.1) {
      for (const side of [-1, 1]) {
        const place = move(last, straight + side * turn, SIZE)
        if (isFree(place, this.pond)) return place
      }
    }
  }

  /** The places that lily pads and other koi react to: nose, back and tail. */
  get body(): Point[] {
    return [this.head, this.trail[16], this.trail[33]]
  }

  /** How far the body is bent in all, as an angle. It is positive in a bend to the right. */
  get bend(): number {
    const line = this.trail
    const angle = (at: number) => Math.atan2(line[at].y - line[at + 3].y, line[at].x - line[at + 3].x)
    const turn = this.heading - angle(LENGTH - 4)
    return Math.atan2(Math.sin(turn), Math.cos(turn))
  }

  private changePace(seconds: number): boolean {
    this.paceLeft -= seconds
    if (this.paceLeft > 0) return false
    const chance = this.random()
    if (chance < 0.04) this.pace = 'dash'
    else if (chance < 0.1) this.pace = 'rest'
    else this.pace = this.pace === 'stroke' ? 'glide' : 'stroke'
    const [from, to] = PACES[this.pace].time
    this.paceLeft = from + this.random() * (to - from)
    return this.pace === 'dash' || (this.pace === 'stroke' && this.random() < 0.3)
  }

  private chooseGoal(seconds: number, school: Koi[]) {
    this.goalAge += seconds
    const distance = Math.hypot(this.goal.x - this.head.x, this.goal.y - this.head.y)
    if (this.goalAge > GOAL_TIME || (!this.leader && distance < 24)) {
      this.goalAge = 0
      this.leader = this.random() < 0.4 ? this.findCompany(school) : undefined
      this.side = this.random() < 0.5 ? 1 : -1
      if (!this.leader) this.goal = this.findGoal()
    }
    if (this.leader) {
      const { head, heading } = this.leader
      const behind = move(head, heading + Math.PI, 18)
      this.goal = move(behind, heading + (this.side * Math.PI) / 2, 37)
    }
  }

  /** The nearest koi it can see. Two never follow each other. */
  private findCompany(school: Koi[]): Koi | undefined {
    let nearest: Koi | undefined
    let best = 160
    for (const koi of school) {
      if (koi === this || koi.leader) continue
      const { x, y } = koi.head
      const distance = Math.hypot(x - this.head.x, y - this.head.y)
      const heading = Math.atan2(y - this.head.y, x - this.head.x)
      if (distance >= best || this.reach(heading, distance) < distance) continue
      best = distance
      nearest = koi
    }
    return nearest
  }

  /** Swims a little faster when it falls behind the koi it follows, and slower when too close. */
  private keepUp(): number {
    if (!this.leader) return 1
    const { x, y } = this.goal
    const ahead = (x - this.head.x) * Math.cos(this.heading) + (y - this.head.y) * Math.sin(this.heading)
    return Math.max(0.5, Math.min(1.6, 1 + ahead / 52))
  }

  private steer(seconds: number, school: Koi[]) {
    const toGoal = Math.atan2(this.goal.y - this.head.y, this.goal.x - this.head.x)
    const wander = toGoal + Math.sin(this.stroke * 0.13) * 0.35
    let x = Math.cos(wander)
    let y = Math.sin(wander)
    const front = move(this.head, this.heading, 8)
    this.blocked = false
    for (const koi of school) {
      if (koi === this) continue
      for (const point of koi.body) {
        const distance = Math.hypot(front.x - point.x, front.y - point.y) || 1
        if (distance >= PERSONAL_SPACE) continue
        const ahead = (point.x - this.head.x) * Math.cos(this.heading) + (point.y - this.head.y) * Math.sin(this.heading)
        if (distance < 24 && ahead > 0) this.blocked = true
        const push = (6 * (1 - distance / PERSONAL_SPACE) ** 1.5) / distance
        x += (front.x - point.x) * push
        y += (front.y - point.y) * push
      }
    }

    const turn = this.clearHeading(Math.atan2(y, x)) - this.heading
    const shortest = Math.atan2(Math.sin(turn), Math.cos(turn))
    // The more it is bent already, the less it can turn further the same way.
    const { bend } = this
    const supple = bend * shortest > 0 ? Math.max(0.1, 1 - Math.abs(bend) / MAX_BEND) : 1
    const limit = this.stuck ? STUCK_TURN : (SLOW_TURN + this.speed / BEND_RADIUS) * supple
    if (!this.stuck) this.detour = 0
    const wish = this.detour * limit || Math.max(-limit, Math.min(limit, shortest * 1.6))
    this.turning += (wish - this.turning) * Math.min(1, seconds * 4)
    this.heading += this.turning * seconds
    if (Math.abs(this.bend) > MAX_BEND && this.bend * this.turning > 0) {
      const angle = this.turning * seconds
      if (!this.swingBody(angle)) {
        // Without room to swing it swims on first or, if there is no way on, turns the other way.
        this.heading -= angle
        this.turning = 0
        if (this.stuck) {
          this.detour = -Math.sign(this.bend)
          this.paddleOut()
        }
      }
    }
  }

  /** Turns the whole body around the head, because it cannot bend further. Not into a text. */
  private swingBody(angle: number): boolean {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const trail = this.trail.map((point) => {
      const [x, y] = [point.x - this.head.x, point.y - this.head.y]
      return { x: this.head.x + x * cos - y * sin, y: this.head.y + x * sin + y * cos }
    })
    if (!trail.every((point) => isFree(point, this.pond))) return false
    this.trail = trail
    return true
  }

  /** Leaves out koi that are not between the two lines. */
  draw(plot: Plot, from?: number, to?: number) {
    const { head, trail, heading, turning, stroke, effort } = this
    this.figure.draw({ head, trail, heading, turning, stroke, effort }, plot, from, to)
  }

  /** The heading closest to the wish that leads past every text. */
  private clearHeading(wish: number): number {
    let best = wish
    let furthest = -1
    for (let step = 0; step <= 12; step++) {
      for (const side of step ? [-1, 1] : [1]) {
        const heading = wish + (side * step * Math.PI) / 12
        const reach = this.reach(heading)
        if (reach >= LOOK_AHEAD) return heading
        if (reach > furthest) {
          furthest = reach
          best = heading
        }
      }
    }
    return best
  }

  private reach(heading: number, furthest = LOOK_AHEAD): number {
    for (let distance = 2; distance < furthest + 2; distance += 2) {
      if (!isFree(move(this.head, heading, distance), this.pond)) return distance - 2
    }
    return furthest
  }

  /** A random free place in view. Small ponds full of text may have none, then it is outside. */
  private findSpot(): Point {
    for (let attempt = 0; attempt < 60; attempt++) {
      const spot = { x: this.random() * this.pond.width, y: this.random() * this.pond.height }
      if (isFree(spot, this.pond)) return spot
    }
    return { x: -OUTSIDE + 1, y: this.pond.height + OUTSIDE - 1 }
  }

  /**
   * A place with a clear way to it, mostly in view. It may be just outside the pond, because on
   * phones the way past a text leads around the edge of the screen.
   */
  private findGoal(): Point {
    const tries = 40
    const triesInView = this.random() < GOALS_IN_VIEW ? tries : 0
    let goal = this.head
    // Without a clear way to a place in view, it looks for one outside as well.
    for (let attempt = 0; attempt < triesInView + tries; attempt++) {
      const margin = attempt < triesInView ? 0 : OUTSIDE - 5
      goal = {
        x: this.random() * (this.pond.width + margin * 2) - margin,
        y: this.random() * this.pond.height,
      }
      const distance = Math.hypot(goal.x - this.head.x, goal.y - this.head.y)
      const heading = Math.atan2(goal.y - this.head.y, goal.x - this.head.x)
      if (distance > LENGTH * SIZE && this.reach(heading, distance) >= distance) return goal
    }
    return goal
  }

  private straightTrail(): Point[] {
    for (let step = 0; step < 24; step++) {
      const heading = this.heading + (step * Math.PI) / 12
      const trail = Array.from({ length: LENGTH }, (_, index) => move(this.head, heading + Math.PI, index * SIZE))
      if (trail.every((point) => isFree(point, this.pond))) {
        this.heading = heading
        return trail
      }
    }
    return Array.from({ length: LENGTH }, () => this.head)
  }
}
