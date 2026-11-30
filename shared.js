// Shared by the form (index.html) and the screen (screen.html).

// After deploying the Google Apps Script (see apps-script/Code.gs), paste its Web app URL here.
window.API_URL = 'https://script.google.com/macros/s/AKfycbxJRBp8EZT0d_kIG6EVtJ4sGHg0AARE8m8V-LSo-bmQ3UbPVL6BAy-PGn3ub4wLKyQa/exec';

// The twelve objects, in the mixed order the form shows them. `to` is how the question points at each one.
window.ITEMS = [
  { key: 'clock',      name: 'השעון על הקיר', to: 'אליו' },
  { key: 'siphon',     name: 'הסיפון מתחת לכיור', to: 'אליו' },
  { key: 'doorbell',   name: 'פעמון הדלת', to: 'אליו' },
  { key: 'fridge',     name: 'האור במקרר', to: 'אליו' },
  { key: 'toothbrush', name: 'מברשת השיניים', to: 'אליה' },
  { key: 'crossing',   name: 'כפתור הנגישות ברמזור', to: 'אליו' },
  { key: 'kettle',     name: 'הקומקום', to: 'אליו' },
  { key: 'breaker',    name: 'מפסק הפחת', to: 'אליו' },
  { key: 'doormat',    name: 'השטיח בכניסה', to: 'אליו' },
  { key: 'remote',     name: 'הנורית בשלט', to: 'אליה' },
  { key: 'lamp',       name: 'המנורה ליד המיטה', to: 'אליה' },
  { key: 'signs',      name: 'שלטי ההכוונה ברחוב', to: 'אליהם' }
];

// Answer codes: the higher the number, the longer since anyone noticed.
window.ANSWERS = ['היום', 'השבוע', 'החודש', 'רק כשהתקלקל', 'לא זוכר'];
