// Four completely synthetic, illustrative sample profiles. No real person, client or business.
// Amounts are whole dollars per month, January to December 2026. Sample project names carry both
// languages; once a user edits a name it is their own text.

export const PRESETS = Object.freeze([
  {
    id: 'webdesign',
    stateCode: 'TX',
    filingStatus: 'dependent',
    streams: [
      { id: 'builds', monthly: [0, 600, 0, 900, 0, 1200, 1500, 0, 800, 0, 1100, 0] },
      { id: 'retainers', monthly: [150, 150, 200, 200, 200, 250, 250, 250, 300, 300, 300, 300] }
    ],
    expenses: [
      { id: 'hosting', monthly: [120, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45] },
      { id: 'gear', monthly: [0, 0, 60, 0, 0, 0, 180, 0, 0, 0, 0, 40] }
    ],
    tax: { w2Wages: 0, w2Withholding: 0, unearnedIncome: 0, priorYearTax: 0, stateRatePct: 0 },
    plan: { startingBuffer: 300, bufferMonths: 2, reinvestPct: 30, stressStart: 5, stressMode: 'top' },
    pricing: { takeHomeGoal: 600, billableHoursWeek: 10, adminPct: 30, overheadMonthly: 60, weeksOff: 6, currentRate: 25, minimumWage: 7.25, projectHours: 20, scopeBufferPct: 15 },
    projects: [
      { key: 'webdesign.bakery', name: { en: 'Bakery landing page', es: 'Página de una panadería' }, fee: 450, estHours: 15, actualHours: 22 },
      { key: 'webdesign.church', name: { en: 'Church event site', es: 'Sitio para un evento de la iglesia' }, fee: 600, estHours: 20, actualHours: 19 },
      { key: 'webdesign.robotics', name: { en: 'Robotics team portfolio', es: 'Portafolio del equipo de robótica' }, fee: 350, estHours: 10, actualHours: 16 }
    ]
  },
  {
    id: 'tutoring',
    stateCode: 'OTHER',
    filingStatus: 'single',
    streams: [
      { id: 'oneonone', monthly: [900, 950, 1000, 1050, 1100, 400, 150, 150, 700, 900, 950, 800] },
      { id: 'groups', monthly: [200, 300, 400, 600, 500, 0, 0, 0, 200, 300, 300, 150] }
    ],
    expenses: [
      { id: 'materials', monthly: [40, 40, 55, 70, 55, 20, 15, 15, 60, 40, 40, 30] },
      { id: 'transport', monthly: [60, 60, 65, 70, 65, 25, 10, 10, 55, 60, 60, 50] }
    ],
    tax: { w2Wages: 3000, w2Withholding: 120, unearnedIncome: 0, priorYearTax: 150, stateRatePct: 3 },
    plan: { startingBuffer: 500, bufferMonths: 3, reinvestPct: 20, stressStart: 3, stressMode: 'top' },
    pricing: { takeHomeGoal: 1200, billableHoursWeek: 14, adminPct: 20, overheadMonthly: 110, weeksOff: 8, currentRate: 30, minimumWage: 7.25, projectHours: 10, scopeBufferPct: 10 },
    projects: [
      { key: 'tutoring.calculus', name: { en: 'AP Calculus 10-session pack', es: 'Paquete de 10 sesiones de cálculo AP' }, fee: 300, estHours: 10, actualHours: 12.5 },
      { key: 'tutoring.sat', name: { en: 'SAT math bootcamp (group)', es: 'Curso intensivo de matemáticas SAT (grupo)' }, fee: 480, estHours: 12, actualHours: 12 },
      { key: 'tutoring.geometry', name: { en: 'Geometry finals review', es: 'Repaso final de geometría' }, fee: 120, estHours: 4, actualHours: 6 }
    ]
  },
  {
    id: 'lawn',
    stateCode: 'FL',
    filingStatus: 'dependent',
    streams: [
      { id: 'lawn', monthly: [0, 0, 300, 700, 950, 1100, 1100, 1000, 800, 450, 200, 0] },
      { id: 'pets', monthly: [250, 200, 200, 250, 300, 450, 500, 400, 250, 250, 350, 450] }
    ],
    expenses: [
      { id: 'fuel', monthly: [10, 10, 60, 90, 110, 120, 120, 110, 90, 60, 20, 10] },
      { id: 'equipment', monthly: [0, 0, 350, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
    ],
    tax: { w2Wages: 0, w2Withholding: 0, unearnedIncome: 0, priorYearTax: 0, stateRatePct: 0 },
    plan: { startingBuffer: 150, bufferMonths: 2, reinvestPct: 25, stressStart: 5, stressMode: 'zero' },
    pricing: { takeHomeGoal: 500, billableHoursWeek: 12, adminPct: 15, overheadMonthly: 60, weeksOff: 10, currentRate: 18, minimumWage: 7.25, projectHours: 3, scopeBufferPct: 10 },
    projects: [
      { key: 'lawn.cleanup', name: { en: 'Corner lot spring cleanup', es: 'Limpieza de primavera, lote de esquina' }, fee: 120, estHours: 4, actualHours: 6.5 },
      { key: 'lawn.mow', name: { en: 'Weekly mow, Oak Street', es: 'Corte semanal, calle Oak' }, fee: 35, estHours: 1.25, actualHours: 1.5 },
      { key: 'lawn.pets', name: { en: 'Holiday pet sitting (5 days)', es: 'Cuidado de mascotas en vacaciones (5 días)' }, fee: 150, estHours: 7.5, actualHours: 7 }
    ]
  },
  {
    id: 'creator',
    stateCode: 'WA',
    filingStatus: 'dependent',
    streams: [
      { id: 'shop', monthly: [80, 40, 1400, 300, 120, 90, 60, 1900, 350, 150, 110, 2200] },
      { id: 'sponsors', monthly: [0, 0, 0, 250, 0, 0, 400, 0, 0, 300, 0, 0] }
    ],
    expenses: [
      { id: 'fees', monthly: [8, 4, 140, 30, 12, 9, 6, 190, 35, 15, 11, 220] },
      { id: 'software', monthly: [25, 25, 120, 25, 25, 25, 25, 140, 25, 25, 25, 160] }
    ],
    tax: { w2Wages: 0, w2Withholding: 0, unearnedIncome: 120, priorYearTax: 0, stateRatePct: 0 },
    plan: { startingBuffer: 200, bufferMonths: 3, reinvestPct: 35, stressStart: 7, stressMode: 'top' },
    pricing: { takeHomeGoal: 450, billableHoursWeek: 8, adminPct: 40, overheadMonthly: 70, weeksOff: 4, currentRate: 22, minimumWage: 7.25, projectHours: 12, scopeBufferPct: 20 },
    projects: [
      { key: 'creator.icons', name: { en: 'Custom icon set commission', es: 'Encargo de un set de íconos' }, fee: 180, estHours: 6, actualHours: 9.5 },
      { key: 'creator.brand', name: { en: 'Brand kit commission', es: 'Encargo de un kit de marca' }, fee: 250, estHours: 8, actualHours: 11 },
      { key: 'creator.video', name: { en: 'Sponsored tutorial video', es: 'Video tutorial patrocinado' }, fee: 300, estHours: 10, actualHours: 9 }
    ]
  }
]);

export const PRESET_IDS = Object.freeze(PRESETS.map((p) => p.id));

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

export const STATE_CODES = Object.freeze(['TX', 'FL', 'WA', 'OTHER']);
