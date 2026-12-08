import { battleSpecies } from './battle-forms.ts';
import { isMegaSpecies, pokemonId } from './catalog.ts';

export function speciesId(name: string): string {
  const species = battleSpecies(name);
  return pokemonId(
    species
      ? isMegaSpecies(species.name) && species.baseSpecies
        ? species.baseSpecies
        : species.name
      : name
  );
}
