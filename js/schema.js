// Standaardschema. Vaste id's, zodat "standaardschema terugzetten" de historie per oefening heel laat.

export const ELASTIEKEN = ['Zwaar', 'Middel', 'Licht', 'Geen'];

export const TYPES = {
  dubbel: 'Gewicht × reps',
  bankblok: 'Bankdrukblok (% van 1RM)',
  elastiek: 'Met elastiek',
  tijd: 'Tijd (minuten)',
};

const O = (id, naam, extra = {}) => ({
  id,
  naam,
  type: 'dubbel',
  sets: 3,
  repMin: 8,
  repMax: 12,
  stap: 2.5,
  rust: 90,
  startGewicht: 0,
  minuten: 15,
  optioneel: false,
  notitie: '',
  verwijderd: false,
  ...extra,
});

export function standaardOefeningen() {
  return [
    O('oef-bank', 'Bankdrukken (paused)', { type: 'bankblok', rust: 150, notitie: '1–2 s stil op de borst' }),
    O('oef-incline-db', 'Incline DB press', { stap: 2 }),
    O('oef-pec-deck', 'Pec deck fly', { repMin: 10, repMax: 15 }),
    O('oef-pushdown', 'Tricep pushdown', { repMin: 10, repMax: 15, rust: 60 }),
    O('oef-lateral', 'Lateral raises', { repMin: 12, repMax: 20, stap: 1, rust: 60 }),
    O('oef-pullup', 'Pull-ups (elastiek)', { type: 'elastiek', repMin: 5, repMax: 8, rust: 120, notitie: 'Lukt 3×8: lichter elastiek' }),
    O('oef-lat-pulldown', 'Lat pulldown'),
    O('oef-cable-row', 'Cable row'),
    O('oef-unilateral-row', 'Unilateral machine row'),
    O('oef-reverse-pec', 'Reverse pec deck fly', { repMin: 12, repMax: 15, rust: 60 }),
    O('oef-bicep-curl', 'Bicep curls', { stap: 2, rust: 60 }),
    O('oef-preacher', 'Preacher curls', { rust: 60 }),
    O('oef-reverse-curl', 'Reverse grip curl (kabel/stang)', { repMin: 10, repMax: 15, rust: 60, optioneel: true }),
    O('oef-squat', 'Squats', { repMin: 6, repMax: 10, rust: 150 }),
    O('oef-ham-curl', 'Hamstring curls', { repMin: 10, repMax: 15 }),
    O('oef-leg-ext', 'Leg extension', { repMin: 10, repMax: 15 }),
    O('oef-calf', 'Calf raises (staand)', { repMin: 10, repMax: 15, rust: 60 }),
    O('oef-knie', 'Knie-stabiliteit', { repMin: 10, repMax: 15, rust: 60, notitie: 'Bv. split squat, step-ups of balans op één been' }),
    O('oef-fiets', 'Fietsen', { type: 'tijd', sets: 1, minuten: 15, rust: 0, optioneel: true }),
  ];
}

export function standaardDagen() {
  return [
    { id: 'dag-push', naam: 'Push', volgorde: 0, verwijderd: false,
      oefeningen: ['oef-bank', 'oef-incline-db', 'oef-pec-deck', 'oef-pushdown', 'oef-lateral', 'oef-fiets'] },
    { id: 'dag-pull', naam: 'Pull', volgorde: 1, verwijderd: false,
      oefeningen: ['oef-pullup', 'oef-lat-pulldown', 'oef-cable-row', 'oef-unilateral-row', 'oef-reverse-pec',
        'oef-bicep-curl', 'oef-preacher', 'oef-reverse-curl', 'oef-fiets'] },
    { id: 'dag-legs', naam: 'Legs', volgorde: 2, verwijderd: false,
      oefeningen: ['oef-squat', 'oef-ham-curl', 'oef-leg-ext', 'oef-calf', 'oef-knie', 'oef-fiets'] },
  ];
}

export function standaardSchema() {
  return { oefeningen: standaardOefeningen(), dagen: standaardDagen() };
}
