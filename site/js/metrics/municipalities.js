/**
 * The municipalities that have their own metrics endpoint. A city group whose
 * municipalities run in separate environments has one endpoint for each of
 * them; any other city group is a single municipality with the id of the group.
 */

// The ids must stay the same as the city ids that scripts/metrics-import-link.sh
// writes into the import code. The first municipality of a group is the one
// that the overview card shows.
const GROUP_MUNICIPALITIES = {
  'tampere-region': [
    { id: 'tampere', name: 'Tampere' },
    { id: 'hameenkyro', name: 'Hämeenkyrö' },
    { id: 'kangasala', name: 'Kangasala' },
    { id: 'lempaala', name: 'Lempäälä' },
    { id: 'nokia', name: 'Nokia' },
    { id: 'orivesi', name: 'Orivesi' },
    { id: 'pirkkala', name: 'Pirkkala' },
    { id: 'vesilahti', name: 'Vesilahti' },
    { id: 'ylojarvi', name: 'Ylöjärvi' },
  ],
};

export function municipalitiesOf(cityGroup) {
  return GROUP_MUNICIPALITIES[cityGroup.id] ?? [{ id: cityGroup.id, name: cityGroup.name }];
}

export function allMunicipalities(cityGroups) {
  return cityGroups.flatMap(municipalitiesOf);
}
