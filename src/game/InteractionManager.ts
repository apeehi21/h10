import type { SharedObjectState } from '../../shared/protocol.ts';
import type { NearbyInteraction } from '../types/game.ts';
import { INTERACTIVE_OBJECTS, type InteractiveObjectDef } from './WorldData.ts';

export class InteractionManager {
  private readonly objects = new Map<string, InteractiveObjectDef>();

  constructor() {
    for (const def of INTERACTIVE_OBJECTS) {
      this.objects.set(def.id, def);
    }
  }

  getObject(id: string): InteractiveObjectDef | undefined {
    return this.objects.get(id);
  }

  findNearest(
    playerX: number,
    playerZ: number,
    localPlayerId: string,
    sittingAt: string | null,
    activeRide: string | null,
    sharedObjects: Record<string, SharedObjectState>,
  ): NearbyInteraction | null {
    if (activeRide) {
      return {
        id: activeRide,
        label: 'Step Off Ferris Wheel',
        sublabel: 'Starlight Fun Fair',
        action: 'leave_ride',
        location: 'fun_fair',
        occupiedByOther: false,
      };
    }

    if (sittingAt) {
      const def = this.objects.get(sittingAt);
      const isSleeping = def?.action === 'sleep';
      return {
        id: sittingAt,
        label: isSleeping ? 'Wake Up' : 'Stand Up',
        sublabel: def?.sublabel,
        action: isSleeping ? 'wake' : 'stand',
        location: def?.location ?? 'courtyard',
        occupiedByOther: false,
      };
    }

    let best: InteractiveObjectDef | null = null;
    let bestDistSq = Infinity;

    for (const def of this.objects.values()) {
      const dx = def.x - playerX;
      const dz = def.z - playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq <= def.radius * def.radius && dSq < bestDistSq) {
        best = def;
        bestDistSq = dSq;
      }
    }

    if (!best) return null;

    const shared = sharedObjects[best.id];
    const occupiedByOther = Boolean(
      shared && shared.occupiedBy && shared.occupiedBy !== localPlayerId,
    );

    return {
      id: best.id,
      label: occupiedByOther ? `${best.label} (Occupied)` : best.label,
      sublabel: best.sublabel,
      action: best.action,
      location: best.location,
      occupiedByOther,
    };
  }
}
