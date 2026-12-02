export interface Municipality {
  id: string;
  name: string;
}

export function municipalitiesOf(cityGroup: Municipality): Municipality[];
export function allMunicipalities(cityGroups: readonly Municipality[]): Municipality[];
