import { DailyStudyPoint, StudyChapter } from '../types/appState';

export const NEET_CHAPTERS: StudyChapter[] = [
  {
    id: 'bio-animal-tissues',
    subject: 'Biology',
    title: 'Animal Tissues',
    ncertUnit: 'Class 11 · Zoology · Structural Organisation in Animals',
    estimatedMinutes: 20,
    masteryPercent: 78,
    keyTakeaways: [
      'Simple squamous epithelium consists of a single layer of flat, tile-like cells forming smooth diffusion boundaries (e.g., endothelium of blood vessels, alveoli).',
      'Goblet cells in the alimentary canal are unicellular glands specialized for mucus secretion.',
      'Ciliated epithelium occurs in inner surfaces of hollow organs like trachea and fallopian tubes to move particles/ova in one direction.',
      'Tight junctions stop substances from leaking across an epithelial tissue layer.',
    ],
    flashcards: [
      {
        id: 'fc-bio-at-1',
        prompt: 'What type of epithelium lines the inner surface of blood vessels (endothelium)?',
        answer: 'Simple squamous epithelium (flat cells with irregular boundaries for minimal friction and easy diffusion).',
      },
      {
        id: 'fc-bio-at-2',
        prompt: 'What is the function of tight junctions between epithelial cells?',
        answer: 'They stop substances from leaking across a tissue layer by tightly sealing plasma membranes.',
      },
    ],
  },
  {
    id: 'phy-electrostatics',
    subject: 'Physics',
    title: 'Electrostatics & Capacitance',
    ncertUnit: 'Class 12 · Unit 1',
    estimatedMinutes: 25,
    masteryPercent: 72,
    keyTakeaways: [
      'Electric field inside a conductor in electrostatic equilibrium is always zero.',
      'Electric potential remains constant throughout the volume of a conducting shell.',
      'Inserting a dielectric of constant K increases parallel-plate capacitance by factor K when fully filled.',
    ],
    flashcards: [
      {
        id: 'fc-phy-1',
        prompt: 'If a battery stays connected while a dielectric slab (K) is inserted, what happens to stored energy U?',
        answer: 'U increases by factor K because V stays constant while capacitance C becomes KC (U = 1/2 CV²).',
      },
      {
        id: 'fc-phy-2',
        prompt: 'What is the electric field just outside a charged conductor of surface charge density σ?',
        answer: 'E = σ / ε₀ perpendicular to the surface (twice the field of a non-conducting thin sheet).',
      },
    ],
  },
  {
    id: 'phy-rotational',
    subject: 'Physics',
    title: 'System of Particles & Rotational Motion',
    ncertUnit: 'Class 11 · Unit 5',
    estimatedMinutes: 30,
    masteryPercent: 58,
    keyTakeaways: [
      'Pure rolling without slipping satisfies v_cm = ωR and a_cm = αR.',
      'Angular momentum L is conserved whenever net external torque about the reference point is zero.',
      'Moment of inertia depends on mass distribution relative to the axis of rotation.',
    ],
    flashcards: [
      {
        id: 'fc-phy-3',
        prompt: 'Compare acceleration down a rough incline for a solid sphere vs a hollow cylinder.',
        answer: 'Solid sphere (I = 2/5 MR²) accelerates faster than hollow cylinder (I = MR²) because a = g sinθ / (1 + I/MR²).',
      },
      {
        id: 'fc-phy-4',
        prompt: 'Does static friction do work during pure rolling down an inclined plane?',
        answer: 'Zero net work, because the instantaneous velocity of the point of contact is zero.',
      },
    ],
  },
  {
    id: 'chem-organic',
    subject: 'Chemistry',
    title: 'Haloalkanes, Haloarenes & Mechanisms',
    ncertUnit: 'Class 12 · Organic Unit 10',
    estimatedMinutes: 20,
    masteryPercent: 68,
    keyTakeaways: [
      'SN1 proceeds via a planar carbocation intermediate, allowing rearrangement and racemization.',
      'SN2 is a single-step concerted backside attack giving 100% Walden inversion.',
      'Aryl halides are far less reactive toward nucleophilic substitution due to partial double-bond character.',
    ],
    flashcards: [
      {
        id: 'fc-chem-1',
        prompt: 'Order of SN2 reactivity among CH₃X, 1°, 2°, and 3° alkyl halides?',
        answer: 'CH₃X > 1° > 2° > 3° due to minimal steric hindrance at the backside attack trajectory.',
      },
      {
        id: 'fc-chem-2',
        prompt: 'Which solvent type favors SN1 reactions: polar protic or polar aprotic?',
        answer: 'Polar protic solvents (like H₂O, EtOH) stabilize both the carbocation and leaving anion.',
      },
    ],
  },
  {
    id: 'chem-equilibrium',
    subject: 'Chemistry',
    title: 'Chemical & Ionic Equilibrium',
    ncertUnit: 'Class 11 · Unit 7',
    estimatedMinutes: 25,
    masteryPercent: 84,
    keyTakeaways: [
      'Equilibrium constant K depends solely on temperature, not initial concentrations or catalysts.',
      'Common ion effect suppresses the degree of ionization of weak electrolytes.',
      'Buffer pH obeys Henderson-Hasselbalch: pH = pKa + log([Salt]/[Acid]).',
    ],
    flashcards: [
      {
        id: 'fc-chem-3',
        prompt: 'How does adding an inert gas at constant volume affect equilibrium composition?',
        answer: 'No shift, because partial pressures and molar concentrations of all reacting species remain unchanged.',
      },
    ],
  },
  {
    id: 'bio-genetics',
    subject: 'Biology',
    title: 'Molecular Basis of Inheritance',
    ncertUnit: 'Class 12 · Genetics Unit 7',
    estimatedMinutes: 20,
    masteryPercent: 86,
    keyTakeaways: [
      'DNA replication is semiconservative; leading strand synthesizes continuously 5′→3′.',
      'In Lac operon, allolactose acts as the inducer binding the repressor protein.',
      'AUG codes for methionine and acts as the initiator codon in eukaryotes and prokaryotes.',
    ],
    flashcards: [
      {
        id: 'fc-bio-1',
        prompt: 'What does the z, y, and a structural gene sequence encode in the Lac operon?',
        answer: 'z → β-galactosidase, y → permease, a → transacetylase.',
      },
      {
        id: 'fc-bio-2',
        prompt: 'Which enzyme removes RNA primers and fills gaps during prokaryotic replication?',
        answer: 'DNA Polymerase I.',
      },
    ],
  },
  {
    id: 'bio-physiology',
    subject: 'Biology',
    title: 'Breathing & Exchange of Gases',
    ncertUnit: 'Class 11 · Human Physiology',
    estimatedMinutes: 15,
    masteryPercent: 79,
    keyTakeaways: [
      'Oxygen-haemoglobin dissociation curve is sigmoid due to cooperative binding.',
      'High pCO₂, high H⁺ (low pH), and high temperature shift the curve right (Bohr effect).',
      '~70% of CO₂ is transported as bicarbonate ions (HCO₃⁻) in blood plasma.',
    ],
    flashcards: [
      {
        id: 'fc-bio-3',
        prompt: 'Which conditions in alveoli favor formation of oxyhaemoglobin?',
        answer: 'High pO₂, low pCO₂, lower H⁺ concentration (higher pH), and lower temperature.',
      },
    ],
  },
];

export const WEEKLY_STUDY_ACTIVITY: DailyStudyPoint[] = [
  { day: 'Mon', hours: 4.5, mcqs: 65 },
  { day: 'Tue', hours: 5.2, mcqs: 80 },
  { day: 'Wed', hours: 3.8, mcqs: 50 },
  { day: 'Thu', hours: 6.1, mcqs: 95 },
  { day: 'Fri', hours: 4.9, mcqs: 70 },
  { day: 'Sat', hours: 5.6, mcqs: 85 },
  { day: 'Sun', hours: 3.5, mcqs: 55 },
];
