// Map environments, separate from later-generation terrain field conditions.
export const environments = {
 indoor: {naturePower: 'swift', camouflage: 'Normal', secondary: {chance: 30, status: 'par'}},
 outdoor: {naturePower: 'razorleaf', camouflage: 'Grass', secondary: {chance: 30, status: 'slp'}},
 cave: {naturePower: 'shadowball', camouflage: 'Rock', secondary: {chance: 30, volatileStatus: 'flinch'}},
 water: {naturePower: 'surf', camouflage: 'Water', secondary: {chance: 30, boosts: {atk: -1}}},
};
export function environment(battle: any) {
 return environments[battle.battleLocation?.terrain as keyof typeof environments] || environments.indoor;
}
