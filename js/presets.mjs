// Four completely synthetic, illustrative sample profiles. No real person, client or business.
// Amounts are whole dollars per month, January to December 2026.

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
      { name: 'Bakery landing page', fee: 450, estHours: 15, actualHours: 22 },
      { name: 'Church event site', fee: 600, estHours: 20, actualHours: 19 },
      { name: 'Robotics team portfolio', fee: 350, estHours: 10, actualHours: 16 }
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
      { name: 'AP Calculus 10-session pack', fee: 300, estHours: 10, actualHours: 12.5 },
      { name: 'SAT math bootcamp (group)', fee: 480, estHours: 12, actualHours: 12 },
      { name: 'Geometry finals review', fee: 120, estHours: 4, actualHours: 6 }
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
      { name: 'Corner lot spring cleanup', fee: 120, estHours: 4, actualHours: 6.5 },
      { name: 'Weekly mow, Oak Street', fee: 35, estHours: 1.25, actualHours: 1.5 },
      { name: 'Holiday pet sitting (5 days)', fee: 150, estHours: 7.5, actualHours: 7 }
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
      { name: 'Custom icon set commission', fee: 180, estHours: 6, actualHours: 9.5 },
      { name: 'Brand kit commission', fee: 250, estHours: 8, actualHours: 11 },
      { name: 'Sponsored tutorial video', fee: 300, estHours: 10, actualHours: 9 }
    ]
  }
]);

export const PRESET_IDS = Object.freeze(PRESETS.map((p) => p.id));

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

export const STATE_CODES = Object.freeze(['TX', 'FL', 'WA', 'OTHER']);
