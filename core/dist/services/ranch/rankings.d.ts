export {};
export interface RanchAnimalRanking {
    animalId: number;
    name: string;
    kind: string;
    requiredLevel: number;
    cycleSec: number;
    firstHarvestSec: number;
    expPerHour: number;
    goldPerHour: number;
    cubCost: number;
    grassCostPerCycle: number;
    netPerCycle: number;
    netGoldPerHour: number;
    paybackHours: number;
    pricePerCycle: number;
}
export interface RanchRankingStat {
    score: number;
    cycleSec: number;
    requiredLevel: number;
}
//# sourceMappingURL=rankings.d.ts.map